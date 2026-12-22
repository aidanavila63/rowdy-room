(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'ttr.host.v1';
  var ACCENT = '#ff2d95';

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      round: 0, total: 12, secs: 25, showVoters: true,
      subs: {}, order: [], questions: [], startRoster: [],
      players: [], votes: {}, endsAt: null,
      history: [], host: null, lastCmd: 0, lastActivity: Date.now(),
      lastSeenAt: {}
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.subs) G.subs = {};
  if (!G.order) G.order = [];
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.questions) G.questions = [];
  if (!G.lastSeenAt) G.lastSeenAt = {};
  if (!G.startRoster) G.startRoster = [];
  save();

  var wantNew = MLT.qs('new') === '1';
  var PLAYLIST = (MLT.qs('pl') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  var PLAYLIST_MODE = MLT.qs('auto') === '1' || PLAYLIST.length > 0;
  if (wantNew) {
    try {
      var keep = ['bus', 'relay'].map(function (k) {
        var v = MLT.qs(k);
        return v ? k + '=' + encodeURIComponent(v) : null;
      }).filter(Boolean).join('&');
      history.replaceState(null, '', location.pathname + (keep ? '?' + keep : ''));
    } catch (e) {}
  }

  function randomCode() {
    var s = '';
    for (var i = 0; i < 4; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)];
    return s;
  }
  function save() { MLT.store(SAVE, G); }

  /* Fisher-Yates — this page doesn't load questions.js or wyr.js, so this
     small generic helper (same shape as questions.js's) lives here too. */
  if (!MLT.shuffle) {
    MLT.shuffle = function (a, rnd) {
      a = a.slice();
      rnd = rnd || Math.random;
      for (var i = a.length - 1; i > 0; i--) {
        var j = Math.floor(rnd() * (i + 1));
        var t = a[i]; a[i] = a[j]; a[j] = t;
      }
      return a;
    };
  }

  /* ------------------------------------------------------------------ */
  /* transport                                                           */
  /* ------------------------------------------------------------------ */
  var bus = null;
  var botTimer = null;
  /* [truthA, truthB, lie] — the lie is always listed last here; buildRound
     shuffles all three into random slots before anyone sees them. */
  var BOT_FACTS = [
    ['once won a hot dog eating contest', 'has a twin sibling', 'has never left the city'],
    ['has met a celebrity in an airport', 'has run a marathon', 'has never broken a bone'],
    ['can touch their toes without bending their knees', 'has worked as a lifeguard', 'has never seen the ocean'],
    ['once got lost in a foreign country', 'has sung karaoke in public', 'has never had a cavity'],
    ['has a twin sibling', 'has met a celebrity in an airport', 'has never ridden a roller coaster'],
    ['once sang karaoke in public', 'once won a hot dog eating contest', 'has never tried sushi'],
    ['has run a marathon', 'once got lost in a foreign country', 'has never pulled an all-nighter'],
    ['once worked as a lifeguard', 'can touch their toes without bending their knees', 'has never broken a phone screen']
  ];

  function connect() {
    if (bus) bus.close();
    bus = MLT.createBus({ code: G.code, role: 'host' });
    $('#status').classList.remove('hidden');
    MLT.wireStatus(bus, $('#status'));
    bus.on(onBusMessage);
  }

  function teardownBus(announce) {
    if (bus) {
      if (announce) bus.send({ t: 'closed' });
      bus.clearState();
      bus.close();
      bus = null;
    }
  }

  function newRoom(forceCode) {
    teardownBus(true);
    botTimer = MLT.exitTesterMode(G, botTimer, $('.brandline'));
    clearInterval(clockTimer);
    G.code = (typeof forceCode === 'string' && /^[A-Z0-9]{4}$/.test(forceCode)) ? forceCode : randomCode();
    G.seq = 0;
    G.phase = 'lobby';
    G.round = 0;
    G.votes = {};
    G.endsAt = null;
    G.players = [];
    G.subs = {};
    G.questions = [];
    G.order = [];
    G.startRoster = [];
    G.history = [];
    G.host = null;
    G.lastCmd = 0;
    G.lastActivity = Date.now();
    G.lastSeenAt = {};
    save();
    connect();
    show('lobby');
    renderLobby();
    makeQR();
    broadcast(true);
    A.ready();
    A.music('lobby');
  }

  function closeRoom(reason) {
    teardownBus(true);
    botTimer = MLT.exitTesterMode(G, botTimer, $('.brandline'));
    clearInterval(clockTimer);
    MLT.store(SAVE, null);
    saved = null;
    G = blankGame();
    save();
    window.__TG = G;
    openStart();
    if (reason) MLT.toast(reason);
  }

  var IDLE_LIMIT = 3 * 60 * 60 * 1000;
  setInterval(function () {
    if (!bus) return;
    if (Date.now() - (G.lastActivity || 0) > IDLE_LIMIT) closeRoom('Room timed out from inactivity');
  }, 60000);

  function enterRoom() {
    connect();
    show(G.phase === 'ask' ? 'ask' : G.phase === 'reveal' ? 'reveal' : G.phase === 'final' ? 'final' : 'lobby');
    renderAll();
    makeQR();
    if (G.phase === 'ask') runClock();
    broadcast(true);
    A.ready();
    A.music(G.phase === 'ask' ? 'round' : 'lobby');
  }

  function openStart() {
    show('start');
    var resumable = !!(saved && saved.code && (saved.players.length || saved.phase !== 'lobby'));
    $('#btnResume').classList.toggle('hidden', !resumable);
    if (resumable) {
      var n = saved.players.length;
      $('#btnResume').textContent = 'Resume room ' + saved.code +
        ' · ' + n + ' player' + (n === 1 ? '' : 's');
      $('#startHint').textContent = 'Creating a new room clears the players and statements. Scores are remembered either way.';
    } else {
      $('#startHint').textContent = '';
    }
  }

  var broadcast = MLT.createBroadcaster({
    debounceMs: 1100,
    publish: function () {
      if (!bus) return;
      G.seq++;
      G.lastActivity = Date.now();
      save();
      bus.sendState({ t: 'state', seq: G.seq, now: Date.now(), s: publicState() });
    }
  });

  function currentQ() { return G.questions[G.round] || { a: '', b: '', c: '', authorId: null, lieSlot: 'a' }; }
  function subCount() { return Object.keys(G.subs).length; }

  function publicState() {
    var q = currentQ();
    var s = {
      phase: G.phase, round: G.round, total: G.total,
      a: q.a, b: q.b, c: q.c, authorId: q.authorId, endsAt: G.endsAt, secs: G.secs,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, pts: p.pts, emoji: p.emoji, color: p.color }; }),
      showVoters: !!G.showVoters,
      host: G.host || null
    };
    if (G.phase === 'lobby') {
      s.subs = G.players.filter(function (p) { return !!G.subs[p.id]; }).map(function (p) { return p.id; });
    }
    if (G.phase === 'ask') {
      s.voted = Object.keys(G.votes);
    } else if (G.phase === 'reveal') {
      s.votes = G.votes;
      var t = tally();
      s.votesA = t.a; s.votesB = t.b; s.votesC = t.c; s.lie = q.lieSlot;
    } else if (G.phase === 'final') {
      s.awards = computeAwards();
    }
    return s;
  }

  function tally() {
    var a = 0, b = 0, c = 0;
    Object.keys(G.votes).forEach(function (v) {
      var p = G.votes[v];
      if (p === 'a') a++; else if (p === 'b') b++; else if (p === 'c') c++;
    });
    return { a: a, b: b, c: c };
  }

  function playerById(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return G.players[i];
    return null;
  }
  function indexOfPlayer(id) {
    for (var i = 0; i < G.players.length; i++) if (G.players[i].id === id) return i;
    return -1;
  }
  function nameOf(id) { var p = playerById(id); return p ? p.name : '—'; }

  /* ------------------------------------------------------------------ */
  /* the author rotation                                                 */
  /* ------------------------------------------------------------------ */
  function pickNextAuthor() {
    if (!G.order.length) {
      var ids = G.players.filter(function (p) { return !!G.subs[p.id]; }).map(function (p) { return p.id; });
      G.order = MLT.shuffle(ids);
    }
    return G.order.shift();
  }

  function buildRound() {
    var authorId = pickNextAuthor();
    if (!authorId) return { a: '', b: '', c: '', authorId: null, lieSlot: 'a' };
    var sub = G.subs[authorId] || { truths: ['', ''], lie: '' };
    var slots = ['a', 'b', 'c'];
    var texts = [sub.truths[0], sub.truths[1], sub.lie];
    var lieIdx = 2;
    /* shuffle texts (and track where the lie landed) together */
    for (var i = texts.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tt = texts[i]; texts[i] = texts[j]; texts[j] = tt;
      if (lieIdx === i) lieIdx = j; else if (lieIdx === j) lieIdx = i;
    }
    return { a: texts[0], b: texts[1], c: texts[2], authorId: authorId, lieSlot: slots[lieIdx] };
  }

  /* ------------------------------------------------------------------ */
  /* incoming                                                            */
  /* ------------------------------------------------------------------ */
  function onBusMessage(m) {
    if (m && m.from) MLT.touchPresence(G, m.from);
    if (m.t === 'hello') {
      if (!m.from || !m.name) return;
      var p = playerById(m.from);
      if (p) {
        if (p.name !== m.name) p.name = String(m.name).slice(0, 18);
        if (m.emoji !== undefined) p.emoji = m.emoji;
        if (m.color !== undefined) p.color = m.color;
      } else {
        if (G.players.length >= 10) {
          if (bus) bus.send({ t: 'full', to: m.from });
          return;
        }
        G.players.push({ id: m.from, name: String(m.name).slice(0, 18), pts: 0, emoji: m.emoji || '', color: m.color || '' });
        A.sfx('join');
      }
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        /* Drop their truths/lie from the round queue too — otherwise an
           un-played submission from someone who's gone keeps sitting in
           G.subs/G.order and a later round gets built around an author
           who's no longer in the room. */
        delete G.subs[m.from];
        var oi = G.order.indexOf(m.from);
        if (oi >= 0) G.order.splice(oi, 1);
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save(); renderAll(); broadcast(true);
      }

    } else if (m.t === 'facts') {
      if (G.phase !== 'lobby') return;
      if (!playerById(m.from)) return;
      var truthA = String(m.truthA || '').trim().slice(0, 100);
      var truthB = String(m.truthB || '').trim().slice(0, 100);
      var lie = String(m.lie || '').trim().slice(0, 100);
      if (truthA.length < 3 || truthB.length < 3 || lie.length < 3) return;
      G.subs[m.from] = { truths: [truthA, truthB], lie: lie };
      A.sfx('blip');
      save(); renderLobby(); broadcast(true);

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      var d = m.do;
      if (d === 'start') { if (G.phase === 'lobby' && G.players.length >= 3 && subCount() >= 2) startGame(); }
      else if (d === 'reveal') { if (G.phase === 'ask') doReveal(); }
      else if (d === 'skip') { if (G.phase === 'ask') skipRound(); }
      else if (d === 'next') { if (G.phase === 'reveal') nextRound(); }
      else if (d === 'timer+') { if (G.phase === 'ask') adjustTimer(5); }
      else if (d === 'timer-') { if (G.phase === 'ask') adjustTimer(-5); }
      else if (d === 'timerOff') { if (G.phase === 'ask') toggleNoTimer(); }
      else if (d === 'again') { if (G.phase === 'final') playAgain(); }

    } else if (m.t === 'vote') {
      if (G.phase !== 'ask' || m.round !== G.round) return;
      var q = currentQ();
      if (m.from === q.authorId) return;               /* can't vote on your own round */
      if (!playerById(m.from) || (m.pick !== 'a' && m.pick !== 'b' && m.pick !== 'c')) return;
      if (G.votes[m.from] === m.pick) return;
      G.votes[m.from] = m.pick;
      A.sfx('pick');
      save(); renderAsk();
      var eligible = MLT.activePlayers(G, G.players, 40000).filter(function (ap) { return ap.id !== q.authorId; }).length;
      if (Object.keys(G.votes).length >= eligible && eligible > 0) {
        setTimeout(function () { if (G.phase === 'ask') doReveal(); }, 700);
      } else {
        broadcast(false);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* tester mode — bots submit truth/lie pairs in the lobby, then vote    */
  /* on which statement is the lie once a round starts                   */
  /* ------------------------------------------------------------------ */
  function botAct() {
    if (!G.testerMode) return;
    var bots = G.players.filter(function (p) { return p.isBot; });
    if (G.phase === 'lobby') {
      bots.forEach(function (bot, i) {
        if (G.subs[bot.id]) return; /* already submitted */
        if (Math.random() > 0.6) return;
        var trio = BOT_FACTS[i % BOT_FACTS.length];
        onBusMessage({ t: 'facts', from: bot.id, truthA: bot.name + ' ' + trio[0], truthB: bot.name + ' ' + trio[1], lie: bot.name + ' ' + trio[2] });
      });
    } else if (G.phase === 'ask') {
      var q = currentQ();
      bots.forEach(function (bot) {
        if (bot.id === q.authorId) return; /* can't vote on your own round */
        if (G.votes[bot.id]) return;
        if (Math.random() > 0.45) return;
        var picks = ['a', 'b', 'c'];
        var pick = picks[Math.floor(Math.random() * 3)];
        onBusMessage({ t: 'vote', from: bot.id, round: G.round, pick: pick });
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /* flow                                                                */
  /* ------------------------------------------------------------------ */
  function startGame() {
    MLT.Ambient.stop();
    G.total = parseInt($('#rounds').value, 10) || G.total || 12;
    var s = parseInt($('#secs').value, 10);
    if (!isNaN(s)) G.secs = s;
    G.showVoters = $('#showVoters').checked;
    G.round = 0;
    G.history = [];
    G.order = [];
    G.startRoster = G.players.map(function (p) { return p.id; });
    G.questions = [buildRound()];
    G.players.forEach(function (p) { p.pts = 0; });
    startRound();
  }

  function startRound() {
    G.phase = 'ask';
    G.votes = {};
    G.endsAt = G.secs > 0 ? Date.now() + G.secs * 1000 : null;
    save();
    show('ask');
    renderAsk();
    broadcast(true);
    runClock();
    A.sfx('start');
    A.music('round');
  }

  var clockTimer = null;
  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#clock');
    if (!G.endsAt) {
      clock.textContent = '∞';
      clock.classList.remove('urgent');
      $('#timerFill').style.width = '100%';
      return;
    }
    var span = Math.max(1, G.secs * 1000);
    var lastSec = -1;
    function tick() {
      var left = G.endsAt - Date.now();
      var sec = Math.ceil(left / 1000);
      if (sec !== lastSec && sec > 0 && sec <= 5) A.sfx(sec <= 3 ? 'hurry' : 'tick');
      lastSec = sec;
      if (left <= 0) {
        clearInterval(clockTimer);
        clock.textContent = '0';
        clock.classList.remove('urgent');
        $('#timerFill').style.width = '0%';
        if (G.phase === 'ask') doReveal();
        return;
      }
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5200);
      $('#timerFill').style.width = Math.max(0, (left / span) * 100) + '%';
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function adjustTimer(delta) {
    var wasOff = !(G.secs > 0);
    G.secs = Math.max(5, Math.min(600, (G.secs > 0 ? G.secs : 0) + delta));
    if (G.phase === 'ask') {
      G.endsAt = (wasOff || !G.endsAt)
        ? Date.now() + G.secs * 1000
        : Math.max(Date.now() + 2000, G.endsAt + delta * 1000);
      runClock();
    }
    save(); renderAsk(); broadcast(true);
  }

  function toggleNoTimer() {
    if (G.secs > 0) {
      G.prevSecs = G.secs; G.secs = 0; G.endsAt = null;
    } else {
      G.secs = G.prevSecs || 25;
      if (G.phase === 'ask') G.endsAt = Date.now() + G.secs * 1000;
    }
    if (G.phase === 'ask') runClock();
    save(); renderAsk(); broadcast(true);
  }

  function doReveal() {
    clearInterval(clockTimer);
    G.phase = 'reveal';
    G.endsAt = null;
    var q = currentQ();
    var t = tally();
    var cast = t.a + t.b + t.c;
    var correctSlot = q.lieSlot;
    var correctCount = t[correctSlot] || 0;
    var wrongCount = cast - correctCount;
    var correctVoters = [], wrongVoters = [];
    Object.keys(G.votes).forEach(function (voter) {
      if (G.votes[voter] === correctSlot) correctVoters.push(voter); else wrongVoters.push(voter);
    });
    if (cast > 0) {
      correctVoters.forEach(function (id) { var p = playerById(id); if (p) p.pts += 1; });
      var author = playerById(q.authorId);
      if (author && wrongCount > 0) author.pts += wrongCount;
    }
    G.history.push({
      authorId: q.authorId, a: q.a, b: q.b, c: q.c, lieSlot: q.lieSlot,
      votesA: t.a, votesB: t.b, votesC: t.c, correctVoters: correctVoters, wrongVoters: wrongVoters
    });
    if (G.round + 1 < G.total) G.questions[G.round + 1] = buildRound();
    save();
    show('reveal');
    renderReveal(t, q);
    broadcast(true);
    A.music('lobby');
    A.sfx('reveal');
    if (cast > 0) setTimeout(function () { A.sfx('winner'); }, 950);
  }

  function nextRound() {
    if (G.round + 1 >= G.total) {
      G.phase = 'final';
      save();
      show('final');
      renderFinal();
      broadcast(true);
      A.music(null);
      A.sfx('gameover');
      setTimeout(function () { if (G.phase === 'final') A.music('victory'); }, 4200);
      return;
    }
    G.round++;
    startRound();
  }

  function skipRound() {
    if (G.phase !== 'ask') return;
    clearInterval(clockTimer);
    G.votes = {};
    /* Was only clearing votes and restarting the clock on the same
       truth/lie pair — actually move on to a fresh one off the queue. */
    G.questions[G.round] = buildRound();
    startRound();
  }

  function playAgain() {
    G.phase = 'lobby';
    G.round = 0; G.votes = {}; G.endsAt = null; G.history = [];
    G.order = []; G.questions = []; G.startRoster = [];
    G.players.forEach(function (p) { p.pts = 0; });
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  }

  /* ------------------------------------------------------------------ */
  /* awards — two different skills, so two different reads               */
  /* ------------------------------------------------------------------ */
  function computeAwards() {
    /* Gate on who started this game (G.startRoster, captured once in
       startGame and left untouched by anyone leaving mid-game), not the
       live G.players count, so awards don't silently vanish just because
       the room thinned out by the end. */
    if ((G.startRoster ? G.startRoster.length : G.players.length) < 3 || !G.history.length) return [];
    var fooled = {}, caught = {};
    G.history.forEach(function (h) {
      if (h.wrongVoters.length) fooled[h.authorId] = (fooled[h.authorId] || 0) + h.wrongVoters.length;
      h.correctVoters.forEach(function (id) { caught[id] = (caught[id] || 0) + 1; });
    });
    function topOf(map) {
      var wid = null, wn = 0;
      Object.keys(map).forEach(function (id) {
        if (!playerById(id)) return;
        if (map[id] > wn) { wn = map[id]; wid = id; }
      });
      return wn > 0 ? { id: wid, n: wn } : null;
    }
    var awards = [];
    var liar = topOf(fooled);
    if (liar) {
      awards.push({ t: 'Best Liar', p: liar.id, c: '#ff2d95',
        d: 'Fooled ' + liar.n + ' of ' + (liar.n === 1 ? 'them' : 'their guesses') + ' with a straight face' });
    }
    var eye = topOf(caught);
    if (eye) {
      awards.push({ t: 'Sharpest Eye', p: eye.id, c: '#22e6ff',
        d: 'Caught the lie ' + eye.n + (eye.n === 1 ? ' time' : ' times') });
    }
    return awards;
  }

  /* ------------------------------------------------------------------ */
  /* render                                                              */
  /* ------------------------------------------------------------------ */
  function joinUrl() {
    var base = location.href.split('?')[0].split('#')[0].replace(/present(\.html)?$/, '');
    var u = base + '?r=' + G.code;
    if (MLT.qs('bus')) u += '&bus=' + MLT.qs('bus');
    if (MLT.qs('relay')) u += '&relay=' + encodeURIComponent(MLT.qs('relay'));
    return u;
  }

  function makeQR() {
    var box = document.getElementById('qr');
    if (!box) return;
    box.innerHTML = '';
    try {
      if (window.QRCode) {
        new QRCode(box, {
          text: joinUrl(), width: 164, height: 164,
          colorDark: '#05040e', colorLight: '#ffffff'
        });
      }
    } catch (e) {}
  }

  function renderLobby() {
    MLT.Ambient.start('two-truths');
    document.documentElement.style.setProperty('--accent', ACCENT);
    var tiles = $('#codeText');
    if (tiles.textContent !== G.code) {
      tiles.innerHTML = '';
      G.code.split('').forEach(function (ch) {
        tiles.appendChild(el('span', { class: 'codechar', text: ch }));
      });
    }
    $('#joinUrl').textContent = joinUrl().replace(/^https?:\/\//, '');

    var box = $('#lobbyPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      var kids = [avatar(p.name, i, null, p), el('span', { text: p.name })];
      if (G.subs[p.id]) kids.push(el('span', { class: 'tag', style: 'color:#3dff9e', text: '✓ ready' }));
      if (G.host === p.id) kids.push(el('span', { class: 'tag', text: '· remote' }));
      box.appendChild(el('span', { class: 'chip' + (G.host === p.id ? ' remote' : '') }, kids));
    });
    renderHostPick();
    $('#pcount').textContent = '(' + G.players.length + ')';
    var ready = subCount();
    $('#subCount').textContent = ready + ' of ' + G.players.length + ' have written their three statements';
    $('#btnStart').disabled = G.players.length < 3 || ready < 2;
    $('#lobbyHint').textContent = G.players.length < 3
      ? 'Waiting for people to join… you need at least 3.'
      : ready < 2
        ? 'Waiting on statements — need at least 2 players ready.'
        : 'Everyone in and ready? Hit start.';
  }

  function renderHostPick() {
    var wrap = $('#hostPickBtns');
    wrap.innerHTML = '';
    $('#hostPick').classList.toggle('hidden', !G.players.length);
    G.players.forEach(function (p) {
      wrap.appendChild(el('button', {
        class: 'ghost mini', 'aria-pressed': G.host === p.id ? 'true' : 'false',
        style: G.host === p.id ? 'border-color:var(--cyan);color:var(--cyan)' : '',
        text: p.name,
        onclick: function () {
          G.host = (G.host === p.id) ? null : p.id;
          save(); renderLobby(); broadcast(true);
        }
      }));
    });
    if (G.host) {
      wrap.appendChild(el('button', {
        class: 'ghost mini', text: 'None',
        onclick: function () { G.host = null; save(); renderLobby(); broadcast(true); }
      }));
    }
    $('#hostPickHint').textContent = G.host
      ? nameOf(G.host) + "'s phone can now start, skip and advance the game — you can walk away from this screen."
      : 'Tap a name to hand the game controls to that phone, so you can play along without standing at this screen.';
  }

  function renderAsk() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    var q = currentQ();
    var idx = indexOfPlayer(q.authorId);
    $('#qBanner').textContent = "It's " + nameOf(q.authorId) + "'s turn";
    $('#qProgress').textContent = 'Q' + (G.round + 1) + ' / ' + G.total;
    $('#optAText').textContent = q.a;
    $('#optBText').textContent = q.b;
    $('#optCText').textContent = q.c;
    var eligible = G.players.length - (playerById(q.authorId) ? 1 : 0);
    $('#votedCount').textContent = Object.keys(G.votes).length;
    $('#votedTotal').textContent = eligible;
    $('#secsNow').textContent = G.secs > 0 ? G.secs + 's per round' : 'no countdown';
    $('#btnNoTimer').textContent = G.secs > 0 ? 'No timer' : 'Timer on';
    $('#btnMinus').disabled = !(G.secs > 5);

    var box = $('#askPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      if (p.id === q.authorId) {
        box.appendChild(el('span', { class: 'chip', style: 'opacity:.55' }, [
          avatar(p.name, i, null, p), el('span', { text: p.name + ' (telling it)' })
        ]));
        return;
      }
      box.appendChild(el('span', { class: 'chip' + (G.votes[p.id] ? ' voted' : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name })
      ]));
    });
  }

  function renderReveal(t, q) {
    document.documentElement.style.setProperty('--accent', ACCENT);
    t = t || tally();
    q = q || currentQ();
    $('#rBanner').textContent = nameOf(q.authorId) + "'s statements";

    var cast = t.a + t.b + t.c;
    var votersFor = function (side) {
      return Object.keys(G.votes).filter(function (v) { return G.votes[v] === side; }).map(nameOf);
    };
    renderOptionBar($('#rOptA'), q.a, t.a, cast, votersFor('a'), q.lieSlot === 'a');
    renderOptionBar($('#rOptB'), q.b, t.b, cast, votersFor('b'), q.lieSlot === 'b');
    renderOptionBar($('#rOptC'), q.c, t.c, cast, votersFor('c'), q.lieSlot === 'c');

    var correctCount = t[q.lieSlot] || 0;
    var wrongCount = cast - correctCount;
    $('#rEscalates').textContent = cast === 0
      ? 'Nobody voted — the truth stays a secret this round.'
      : correctCount + ' of ' + cast + ' caught the lie · ' + nameOf(q.authorId) + ' fooled ' + wrongCount;
    $('#rProgress').textContent = 'Q' + (G.round + 1) + ' / ' + G.total;
    $('#btnNext').textContent = (G.round + 1 >= G.total) ? 'Final standings' : 'Next question';
  }

  function renderOptionBar(node, text, n, cast, voters, isLie) {
    node.innerHTML = '';
    var pct = cast ? Math.round((n / cast) * 100) : 0;
    node.appendChild(el('div', { class: 'ttr-tag', style: 'color:' + (isLie ? '#ff2d95' : '#3dff9e'), text: isLie ? 'THE LIE' : 'TRUE' }));
    node.appendChild(el('div', { class: 'ttr-opt-label', text: text }));
    var track = el('div', { class: 'track' }, [el('i', { style: 'width:0%;background:' + (isLie ? '#ff2d95' : '#3dff9e') })]);
    node.appendChild(el('div', {}, [track]));
    var meta = el('div', { class: 'tiny', text: n + (n === 1 ? ' vote' : ' votes') + (isLie ? ' picked this as the lie' : ' picked this as true') });
    node.appendChild(meta);
    if (G.showVoters && voters.length) node.appendChild(el('div', { class: 'voters', text: voters.join(', ') }));
    setTimeout(function () { track.firstChild.style.width = pct + '%'; }, 60);
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); }, awards: computeAwards() });
    document.documentElement.style.setProperty('--accent', '#ffd23f');
    var sorted = G.players.slice().sort(function (a, b) { return b.pts - a.pts; });
    MLT.renderPodium($('#podium'), sorted, {
      score: function (p) { return p.pts + (p.pts === 1 ? ' point' : ' points'); },
      colorIdx: function (p) { return indexOfPlayer(p.id); },
      onWinnerRevealed: function () {
        MLT.Celebrate.twoTruths();
      }
    });

    var lb = $('#lb');
    lb.innerHTML = '';
    sorted.slice(3).forEach(function (p, i) {
      lb.appendChild(el('div', { class: 'lbrow' }, [
        el('div', { class: 'rank', text: String(i + 4) }),
        el('div', { class: 'name' }, [avatar(p.name, indexOfPlayer(p.id)), el('span', { text: p.name })]),
        el('div', { class: 'pts', text: p.pts + (p.pts === 1 ? ' pt' : ' pts') })
      ]));
    });

    var box = $('#awards');
    box.innerHTML = '';
    computeAwards().forEach(function (aw) {
      var idx = indexOfPlayer(aw.p);
      box.appendChild(el('div', { class: 'award', style: '--ac:' + aw.c }, [
        el('div', { class: 't', text: aw.t }),
        el('div', { class: 'w' }, [avatar(nameOf(aw.p), idx), el('span', { text: nameOf(aw.p) })]),
        el('div', { class: 'd', text: aw.d })
      ]));
    });

    $('#finalTitle').textContent = sorted.length && sorted[0].pts
      ? sorted[0].name + ' can\'t be trusted (or fooled)'
      : 'Final standings';
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'ask') renderAsk();
    else if (G.phase === 'reveal') renderReveal();
    else renderFinal();
  }

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */
  $('#btnCreate').addEventListener('click', newRoom);
  $('#btnResume').addEventListener('click', enterRoom);
  $('#toggleTester').addEventListener('click', function (e) {
    e.preventDefault();
    $('#testerBox').classList.remove('hidden');
    $('#testerCode').focus();
  });
  $('#testerCode').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') $('#btnTester').click();
  });
  $('#btnTester').addEventListener('click', function () {
    var n = MLT.parseTesterCode($('#testerCode').value);
    if (n === null) { MLT.toast('Not a recognized code'); return; }
    newRoom();
    MLT.enterTesterMode(G, n);
    renderLobby();
    MLT.markTesterBadge($('.brandline'));
    broadcast(true);
    botTimer = MLT.startBotLoop(G, botAct, 1100);
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'two-truths', bus: bus, G: G }, startGame); });
  $('#showVoters').addEventListener('change', function () {
    G.showVoters = $('#showVoters').checked; save(); broadcast(true);
  });
  $('#secs').addEventListener('change', function () {
    var v = parseInt($('#secs').value, 10);
    G.secs = isNaN(v) ? 25 : v;
    save();
  });
  $('#btnMinus').addEventListener('click', function () { adjustTimer(-5); });
  $('#btnPlus').addEventListener('click', function () { adjustTimer(5); });
  $('#btnNoTimer').addEventListener('click', toggleNoTimer);
  $('#btnReveal').addEventListener('click', function () { if (G.phase === 'ask') doReveal(); });
  $('#btnSkip').addEventListener('click', skipRound);
  $('#btnNext').addEventListener('click', nextRound);
  $('#btnAgain').addEventListener('click', playAgain);
  $('#btnHome').addEventListener('click', newRoom);

  $('#rounds').value = String(G.total);
  if ($('#rounds').selectedIndex < 0) $('#rounds').value = '12';
  if (PLAYLIST_MODE) {
    var firstOpt = $('#rounds').options[0];
    if (firstOpt) { $('#rounds').value = firstOpt.value; }
    $('#rounds').dispatchEvent(new Event('change'));
  }
  $('#secs').value = String(G.secs);
  if ($('#secs').selectedIndex < 0) $('#secs').value = '25';
  $('#showVoters').checked = !!G.showVoters;

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase());
  else if (wantNew) newRoom();
  else if (saved && (saved.phase === 'ask' || saved.phase === 'reveal')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__TG = G;
})();
