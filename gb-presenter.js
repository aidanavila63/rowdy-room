(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'gb.host.v1';
  var ACCENT = '#3dff9e';

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      round: 0, total: 15, secs: 20, showVoters: true,
      packs: MLT.GB_PACKS.map(function (p) { return p.id; }),
      questions: [],
      players: [], votes: {}, endsAt: null,
      history: [], host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {}
    };
  }

  var botTimer = null;

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.packs || !G.packs.length) G.packs = MLT.GB_PACKS.map(function (p) { return p.id; });
  if (!G.questions) G.questions = [];
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.lastSeenAt) G.lastSeenAt = {};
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

  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    var r = Math.round(n * 100) / 100;
    return (r % 1 === 0) ? String(r) : String(r.toFixed(2)).replace(/0+$/, '').replace(/\.$/, '');
  }

  /* ------------------------------------------------------------------ */
  /* transport                                                           */
  /* ------------------------------------------------------------------ */
  var bus = null;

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
    G.questions = [];
    G.history = [];
    G.host = null;
    G.lastCmd = 0;
    G.lastActivity = Date.now();
    G.lastSeenAt = {};
    save();
    connect();
    show('lobby');
    renderLobby();
    renderPacks();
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
    window.__GBG = G;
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
      $('#startHint').textContent = 'Creating a new room clears the players. Scores are remembered either way.';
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

  function currentQ() { return G.questions[G.round] || { q: '', answer: 0, unit: '' }; }

  function poolFromPacks() {
    var pool = [];
    MLT.GB_PACKS.forEach(function (pk) {
      if (G.packs.indexOf(pk.id) < 0) return;
      pk.items.forEach(function (it) { pool.push(it); });
    });
    return pool;
  }

  function crowdAverage() {
    var vals = Object.keys(G.votes).map(function (id) { return G.votes[id]; }).filter(function (v) { return isFinite(v); });
    if (!vals.length) return null;
    return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  }

  function publicState() {
    var q = currentQ();
    var s = {
      phase: G.phase, round: G.round, total: G.total,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, pts: p.pts, emoji: p.emoji, color: p.color }; }),
      showVoters: !!G.showVoters,
      host: G.host || null
    };
    if (G.phase === 'ask' || G.phase === 'reveal') {
      s.q = q.q;
      s.unit = q.unit || '';
    }
    if (G.phase === 'ask') {
      s.voted = Object.keys(G.votes);
    } else if (G.phase === 'reveal') {
      s.answer = q.answer;
      s.votes = G.votes;
      s.crowdAvg = crowdAverage();
    } else if (G.phase === 'final') {
      s.awards = computeAwards();
    }
    return s;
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
          if (bus) bus.send({ t: 'roomfull', to: m.from });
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
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save(); renderAll(); broadcast(true);
      }

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      var d = m.do;
      if (d === 'start') { if (G.phase === 'lobby' && G.players.length >= 2 && poolFromPacks().length >= 1) startGame(); }
      else if (d === 'reveal') { if (G.phase === 'ask') doReveal(); }
      else if (d === 'skip') { if (G.phase === 'ask') skipRound(); }
      else if (d === 'next') { if (G.phase === 'reveal') nextRound(); }
      else if (d === 'timer+') { if (G.phase === 'ask') adjustTimer(5); }
      else if (d === 'timer-') { if (G.phase === 'ask') adjustTimer(-5); }
      else if (d === 'timerOff') { if (G.phase === 'ask') toggleNoTimer(); }
      else if (d === 'again') { if (G.phase === 'final') playAgain(); }

    } else if (m.t === 'vote') {
      if (G.phase !== 'ask' || m.round !== G.round) return;
      if (!playerById(m.from)) return;
      var val = Number(m.pick);
      if (!isFinite(val) || Math.abs(val) > 1e12) return;
      if (G.votes[m.from] === val) return;
      G.votes[m.from] = val;
      A.sfx('pick');
      save(); renderAsk();
      if (G.players.length > 0 && Object.keys(G.votes).length >= MLT.activePlayers(G, G.players, 40000).length) {
        setTimeout(function () { if (G.phase === 'ask') doReveal(); }, 700);
      } else {
        broadcast(false);
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* flow                                                                */
  /* ------------------------------------------------------------------ */
  function startGame() {
    MLT.Ambient.stop();
    var desired = parseInt($('#rounds').value, 10) || G.total || 15;
    var s = parseInt($('#secs').value, 10);
    if (!isNaN(s)) G.secs = s;
    G.showVoters = $('#showVoters').checked;
    var pool = MLT.shuffle(poolFromPacks());
    G.total = Math.min(desired, pool.length);
    G.questions = pool.slice(0, G.total);
    G.round = 0;
    G.history = [];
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
      G.secs = G.prevSecs || 20;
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
    var scores = {};
    Object.keys(G.votes).forEach(function (voter) {
      var p = playerById(voter);
      if (!p) return;
      var sc = MLT.gbScore(G.votes[voter], q.answer);
      scores[voter] = sc;
      p.pts += sc;
    });
    G.history.push({ q: q.q, answer: q.answer, unit: q.unit, guesses: Object.assign({}, G.votes), scores: scores });
    save();
    show('reveal');
    renderReveal(q);
    broadcast(true);
    A.music('lobby');
    A.sfx('reveal');
    var top = Object.keys(scores).reduce(function (m, id) { return Math.max(m, scores[id]); }, 0);
    if (top >= 90) setTimeout(function () { A.sfx('winner'); }, 950);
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
    if (G.round + 1 >= G.questions.length) { doReveal(); return; }
    G.questions.splice(G.round, 1);
    if (G.total > G.questions.length) G.total = G.questions.length;
    startRound();
  }

  function playAgain() {
    G.phase = 'lobby';
    G.round = 0; G.votes = {}; G.endsAt = null; G.history = [];
    G.questions = [];
    G.players.forEach(function (p) { p.pts = 0; });
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  }

  /* ------------------------------------------------------------------ */
  /* awards                                                              */
  /* ------------------------------------------------------------------ */
  function computeAwards() {
    if (G.players.length < 3 || !G.history.length) return [];
    var best = null, worst = null;
    G.history.forEach(function (h) {
      Object.keys(h.scores).forEach(function (id) {
        if (!playerById(id)) return;
        var sc = h.scores[id];
        if (!best || sc > best.n) best = { id: id, n: sc };
        if (!worst || sc < worst.n) worst = { id: id, n: sc };
      });
    });
    var awards = [];
    if (best && best.n > 0) {
      awards.push({ t: 'Human Calculator', p: best.id, c: '#3dff9e',
        d: 'Landed a guess worth ' + best.n + ' out of 100 points in a single round' });
    }
    if (worst && worst.n < best.n) {
      awards.push({ t: 'Way Off', p: worst.id, c: '#ff8a3d',
        d: 'A single guess that scored just ' + worst.n + ' out of 100 — not even close' });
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
    MLT.Ambient.start('group-brain');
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
      if (G.host === p.id) kids.push(el('span', { class: 'tag', text: '· remote' }));
      box.appendChild(el('span', { class: 'chip' + (G.host === p.id ? ' remote' : '') }, kids));
    });
    renderHostPick();
    $('#pcount').textContent = '(' + G.players.length + ')';
    var avail = poolFromPacks().length;
    $('#btnStart').disabled = G.players.length < 2 || avail < 1;
    $('#lobbyHint').textContent = G.players.length < 2
      ? 'Waiting for people to join… you need at least 2.'
      : avail < 1
        ? 'Pick at least one question pack in Settings.'
        : 'Everyone in? Hit start.';
    renderPacks();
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

  function renderPacks() {
    var box = $('#packs');
    if (!box) return;
    box.innerHTML = '';
    MLT.GB_PACKS.forEach(function (p) {
      var on = G.packs.indexOf(p.id) >= 0;
      box.appendChild(el('button', {
        class: 'pack', 'aria-pressed': on ? 'true' : 'false', 'data-pack': p.id,
        style: '--pc:' + p.accent,
        onclick: function () {
          var i = G.packs.indexOf(p.id);
          if (i >= 0) G.packs.splice(i, 1); else G.packs.push(p.id);
          save(); renderPacks(); renderLobby();
        }
      }, [
        el('span', { class: 'em', text: p.emoji }),
        el('span', { text: p.name }),
        el('span', { class: 'n', text: String(p.items.length) })
      ]));
    });
    var avail = poolFromPacks().length;
    $('#qcount').textContent = avail
      ? avail + ' question' + (avail === 1 ? '' : 's') + ' ready' + (G.packs.length ? ' · ' + G.packs.length + ' pack' + (G.packs.length > 1 ? 's' : '') : '')
      : 'Pick at least one pack.';
  }

  function renderAsk() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    var q = currentQ();
    $('#qProgress').textContent = 'Q' + (G.round + 1) + ' / ' + G.total;
    $('#qText').textContent = q.q;
    $('#qUnit').textContent = q.unit ? 'Answer in ' + q.unit : '';
    $('#votedCount').textContent = Object.keys(G.votes).length;
    $('#votedTotal').textContent = G.players.length;
    $('#secsNow').textContent = G.secs > 0 ? G.secs + 's per round' : 'no countdown';
    $('#btnNoTimer').textContent = G.secs > 0 ? 'No timer' : 'Timer on';
    $('#btnMinus').disabled = !(G.secs > 5);

    var box = $('#askPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' + (G.votes[p.id] !== undefined ? ' voted' : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name })
      ]));
    });
  }

  function renderReveal(q) {
    document.documentElement.style.setProperty('--accent', ACCENT);
    q = q || currentQ();
    $('#rText').textContent = q.q;
    $('#rAnswer').textContent = fmt(q.answer) + (q.unit ? ' ' + q.unit : '');
    var crowd = crowdAverage();
    $('#rCrowd').textContent = crowd === null ? '—' : fmt(crowd) + (q.unit ? ' ' + q.unit : '');
    $('#rCrowdScore').textContent = crowd === null ? '—' : MLT.gbScore(crowd, q.answer) + ' / 100';

    var bars = $('#rBars');
    bars.innerHTML = '';
    var last = G.history[G.history.length - 1] || { scores: {} };
    var rows = G.players.map(function (p, i) {
      return { p: p, i: i, guess: G.votes[p.id], score: last.scores[p.id] };
    }).filter(function (r) { return r.guess !== undefined; })
      .sort(function (a, b) { return b.score - a.score; });
    rows.forEach(function (r) {
      var col = MLT.colorFor(r.i);
      var fill = el('i', { style: 'background:' + col + ';color:' + col });
      var cell = el('div', {}, [el('div', { class: 'track' }, [fill])]);
      cell.appendChild(el('div', { class: 'voters', text: 'guessed ' + fmt(r.guess) + (q.unit ? ' ' + q.unit : '') }));
      var num = el('div', { class: 'n', text: '0' });
      bars.appendChild(el('div', { class: 'bar' }, [
        el('div', { class: 'who' }, [avatar(r.p.name, r.i), el('span', { text: r.p.name })]),
        cell, num
      ]));
      setTimeout(function () { MLT.countUp(num, r.score, 700); fill.style.width = r.score + '%'; }, 60);
    });
    var noGuess = G.players.filter(function (p) { return G.votes[p.id] === undefined; });
    if (noGuess.length) {
      bars.appendChild(el('div', { class: 'tiny', style: 'color:var(--dimmer);margin-top:2px', text: 'Sat out: ' + noGuess.map(function (p) { return p.name; }).join(', ') }));
    }

    $('#rProgress').textContent = 'Q' + (G.round + 1) + ' / ' + G.total;
    $('#btnNext').textContent = (G.round + 1 >= G.total) ? 'Final standings' : 'Next question';
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); }, awards: computeAwards() });
    document.documentElement.style.setProperty('--accent', '#3dff9e');
    var sorted = G.players.slice().sort(function (a, b) { return b.pts - a.pts; });
    MLT.renderPodium($('#podium'), sorted, {
      score: function (p) { return p.pts + ' pts'; },
      colorIdx: function (p) { return indexOfPlayer(p.id); },
      onWinnerRevealed: function () {
        MLT.confetti(sorted.slice(0, 3).map(function (p) { return MLT.colorFor(indexOfPlayer(p.id)); }));
        MLT.Celebrate.groupBrain();
      }
    });

    var lb = $('#lb');
    lb.innerHTML = '';
    sorted.slice(3).forEach(function (p, i) {
      lb.appendChild(el('div', { class: 'lbrow' }, [
        el('div', { class: 'rank', text: String(i + 4) }),
        el('div', { class: 'name' }, [avatar(p.name, indexOfPlayer(p.id)), el('span', { text: p.name })]),
        el('div', { class: 'pts', text: p.pts + ' pts' })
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

    $('#finalTitle').textContent = sorted.length
      ? sorted[0].name + " has the biggest brain"
      : 'Final standings';
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'ask') renderAsk();
    else if (G.phase === 'reveal') renderReveal();
    else renderFinal();
  }

  /* ------------------------------------------------------------------ */
  /* tester mode — bot "players" that act through the same onBusMessage  */
  /* a real gb-player.js would hit. See MLT.startBotLoop in ui.js for the */
  /* loop that calls botAct() on an interval while G.testerMode is on.    */
  /* ------------------------------------------------------------------ */
  function botAct() {
    if (!G || !G.testerMode) return;
    var bots = G.players.filter(function (p) { return p.isBot; });
    if (!bots.length || G.phase !== 'ask') return;
    var answer = Number(currentQ().answer);
    bots.forEach(function (bot) {
      if (G.votes[bot.id] !== undefined) return;
      if (Math.random() > 0.4) return;
      var guess;
      if (!isFinite(answer)) {
        guess = Math.round(Math.random() * 100);
      } else if (Math.random() < 0.5) {
        /* close guess — within ~8% of the real answer (or a few units if the
           answer is tiny/zero, so the spread never collapses to nothing) */
        var spread = Math.max(1, Math.abs(answer) * 0.08);
        guess = answer + (Math.random() * 2 - 1) * spread;
      } else {
        /* way off, for a realistic spread of scores */
        var spread2 = Math.max(5, Math.abs(answer) * 0.6);
        guess = answer + (Math.random() * 2 - 1) * spread2;
      }
      guess = Math.round(guess * 100) / 100;
      onBusMessage({ t: 'vote', from: bot.id, round: G.round, pick: guess });
    });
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
    if (e.key === 'Enter') { e.preventDefault(); $('#btnTester').click(); }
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
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'group-brain', bus: bus, G: G }, startGame); });
  $('#showVoters').addEventListener('change', function () {
    G.showVoters = $('#showVoters').checked; save(); broadcast(true);
  });
  $('#packAll').addEventListener('click', function () {
    G.packs = MLT.GB_PACKS.map(function (p) { return p.id; });
    save(); renderPacks(); renderLobby();
  });
  $('#packNone').addEventListener('click', function () { G.packs = []; save(); renderPacks(); renderLobby(); });
  $('#rounds').addEventListener('change', function () {
    G.total = parseInt($('#rounds').value, 10) || G.total || 15;
    save();
  });
  $('#secs').addEventListener('change', function () {
    var v = parseInt($('#secs').value, 10);
    G.secs = isNaN(v) ? 20 : v;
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
  if ($('#rounds').selectedIndex < 0) $('#rounds').value = '15';
  if (PLAYLIST_MODE) {
    var firstOpt = $('#rounds').options[0];
    if (firstOpt) { $('#rounds').value = firstOpt.value; }
    $('#rounds').dispatchEvent(new Event('change'));
  }
  $('#secs').value = String(G.secs);
  if ($('#secs').selectedIndex < 0) $('#secs').value = '20';
  $('#showVoters').checked = !!G.showVoters;
  renderPacks();

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase());
  else if (wantNew) newRoom();
  else if (saved && (saved.phase === 'ask' || saved.phase === 'reveal')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__GBG = G;
})();
