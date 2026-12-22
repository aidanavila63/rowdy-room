(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'alibi.host.v1';
  var ACCENT = '#ff2d95';
  var VOTE_SECS = 20;

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      round: 0, total: 8, secs: 30,
      packs: MLT.ALIBI_PACKS.map(function (p) { return p.id; }),
      usedCrimes: [], item: null,
      suspectId: null, suspectBag: [], lastSuspectId: null,
      questions: [], answers: {}, votes: {},
      players: [], endsAt: null,
      history: [], host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {}
    };
  }

  var botTimer = null;

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.packs || !G.packs.length) G.packs = MLT.ALIBI_PACKS.map(function (p) { return p.id; });
  if (!G.usedCrimes) G.usedCrimes = [];
  if (!G.suspectBag) G.suspectBag = [];
  if (!G.questions) G.questions = [];
  if (!G.answers) G.answers = {};
  if (!G.votes) G.votes = {};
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
    clearInterval(voteClockTimer);
    G.code = (typeof forceCode === 'string' && /^[A-Z0-9]{4}$/.test(forceCode)) ? forceCode : randomCode();
    G.seq = 0;
    G.phase = 'lobby';
    G.round = 0;
    G.usedCrimes = [];
    G.item = null;
    G.suspectId = null;
    G.suspectBag = [];
    G.lastSuspectId = null;
    G.questions = [];
    G.answers = {};
    G.votes = {};
    G.endsAt = null;
    G.players = [];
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
    clearInterval(voteClockTimer);
    MLT.store(SAVE, null);
    saved = null;
    G = blankGame();
    save();
    window.__ALG = G;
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
    show(G.phase === 'ask' ? 'ask' : G.phase === 'grill' ? 'grill' : G.phase === 'vote' ? 'vote' : G.phase === 'reveal' ? 'reveal' : G.phase === 'final' ? 'final' : 'lobby');
    renderAll();
    renderPacks();
    makeQR();
    if (G.phase === 'ask') runClock();
    if (G.phase === 'vote') runVoteClock();
    broadcast(true);
    A.ready();
    A.music(G.phase === 'ask' || G.phase === 'grill' || G.phase === 'vote' ? 'round' : 'lobby');
  }

  function openStart() {
    show('start');
    var resumable = !!(saved && saved.code && (saved.players.length || saved.phase !== 'lobby'));
    $('#btnResume').classList.toggle('hidden', !resumable);
    if (resumable) {
      var n = saved.players.length;
      $('#btnResume').textContent = 'Resume room ' + saved.code +
        ' · ' + n + ' player' + (n === 1 ? '' : 's');
      $('#startHint').textContent = 'Creating a new room clears the players and scores.';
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

  function askers() {
    return MLT.activePlayers(G, G.players, 40000).filter(function (p) { return p.id !== G.suspectId; });
  }

  function publicState() {
    var s = {
      phase: G.phase, round: G.round, total: G.total, secs: G.secs, endsAt: G.endsAt,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, pts: p.pts, emoji: p.emoji, color: p.color }; }),
      host: G.host || null
    };
    if (G.phase === 'lobby') {
      s.packs = G.packs;
    } else if (G.phase === 'ask') {
      s.vagueCrime = G.item ? G.item.vague : '';
      s.questions = G.questions;
    } else if (G.phase === 'grill') {
      s.vagueCrime = G.item ? G.item.vague : '';
      s.questions = G.questions;
      s.answers = G.answers;
    } else if (G.phase === 'vote') {
      s.vagueCrime = G.item ? G.item.vague : '';
      s.questions = G.questions;
      s.answers = G.answers;
      s.voted = Object.keys(G.votes);
    } else if (G.phase === 'reveal') {
      var h = G.history[G.history.length - 1] || {};
      s.crime = h.crime; s.suspectId = h.suspectId;
      s.questions = h.questions; s.answers = h.answers; s.votes = h.votes;
      s.correctVoters = h.correctVoters; s.wrongVoters = h.wrongVoters; s.totalVoters = h.totalVoters;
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
  function questionById(id) {
    for (var i = 0; i < G.questions.length; i++) if (G.questions[i].id === id) return G.questions[i];
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* crime pool + suspect rotation                                       */
  /* ------------------------------------------------------------------ */
  function poolFromPacks() {
    var pool = [];
    MLT.ALIBI_PACKS.forEach(function (pk) {
      if (G.packs.indexOf(pk.id) < 0) return;
      pk.items.forEach(function (it) { pool.push(it); });
    });
    return pool;
  }

  function pickItem() {
    var pool = poolFromPacks();
    if (!pool.length) return { secret: 'Pick at least one pack to continue…', vague: 'Pick at least one pack to continue…' };
    var avail = pool.filter(function (it) { return G.usedCrimes.indexOf(it.secret) < 0; });
    if (!avail.length) { G.usedCrimes = []; avail = pool.slice(); }
    var item = avail[Math.floor(Math.random() * avail.length)];
    G.usedCrimes.push(item.secret);
    return item;
  }

  /* Round-robins the suspect role through everyone currently in the room
     before anyone repeats, refilling (and re-shuffling) the bag once it's
     empty, and avoiding an immediate back-to-back repeat where possible.
     The bag is filtered against the live roster on every draw, so a player
     who already left is simply skipped rather than ever being picked. */
  function nextSuspect() {
    var ids = G.players.map(function (p) { return p.id; });
    if (!ids.length) return null;
    G.suspectBag = (G.suspectBag || []).filter(function (id) { return ids.indexOf(id) >= 0; });
    if (!G.suspectBag.length) {
      G.suspectBag = MLT.shuffle(ids);
      if (G.suspectBag.length > 1 && G.suspectBag[0] === G.lastSuspectId) {
        G.suspectBag.push(G.suspectBag.shift());
      }
    }
    var next = G.suspectBag.shift();
    G.lastSuspectId = next;
    return next;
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
        var wasSuspect = G.suspectId === m.from;
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (wasSuspect && (G.phase === 'ask' || G.phase === 'grill')) {
          renderAll(); broadcast(true);
          MLT.toast('The suspect left — starting a fresh round');
          startRound();
          return;
        }
        renderAll(); broadcast(true);
      }

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      var d = m.do;
      if (d === 'start') { if (G.phase === 'lobby' && G.players.length >= 3 && poolFromPacks().length) startGame(); }
      else if (d === 'lock') { if (G.phase === 'ask') lockQuestions(); }
      else if (d === 'skip') { if (G.phase === 'ask') skipRound(); }
      else if (d === 'forceVote') { if (G.phase === 'grill') moveToVote(); }
      else if (d === 'reveal') { if (G.phase === 'vote') doReveal(); }
      else if (d === 'next') { if (G.phase === 'reveal') nextRound(); }
      else if (d === 'timer+') { if (G.phase === 'ask') adjustTimer(5); }
      else if (d === 'timer-') { if (G.phase === 'ask') adjustTimer(-5); }
      else if (d === 'timerOff') { if (G.phase === 'ask') toggleNoTimer(); }
      else if (d === 'again') { if (G.phase === 'final') playAgain(); }

    } else if (m.t === 'question') {
      if (G.phase !== 'ask' || m.round !== G.round) return;
      if (!playerById(m.from)) return;
      if (m.from === G.suspectId) return;
      if (G.questions.some(function (q) { return q.from === m.from; })) return;
      var qtext = String(m.text || '').trim().slice(0, 80);
      if (qtext.length < 3) return;
      G.questions.push({ id: MLT.uid(), from: m.from, text: qtext });
      A.sfx('blip');
      save(); renderAsk(); broadcast(true);
      if (G.questions.length >= askers().length) {
        setTimeout(function () { if (G.phase === 'ask') lockQuestions(); }, 500);
      }

    } else if (m.t === 'answer') {
      if (G.phase !== 'grill' || m.round !== G.round) return;
      if (m.from !== G.suspectId) return;
      var q = questionById(m.qid);
      if (!q || G.answers[m.qid]) return;
      var atext = String(m.text || '').trim().slice(0, 140);
      if (atext.length < 1) return;
      G.answers[m.qid] = atext;
      A.sfx('blip');
      save(); renderGrill(); broadcast(true);
      if (Object.keys(G.answers).length >= G.questions.length) {
        setTimeout(function () { if (G.phase === 'grill') moveToVote(); }, 700);
      }

    } else if (m.t === 'vote') {
      if (G.phase !== 'vote' || m.round !== G.round) return;
      if (!playerById(m.from)) return;
      if (!playerById(m.pick)) return;
      if (m.pick === m.from) {
        if (bus) bus.send({ t: 'selfvote', to: m.from });
        return;
      }
      if (G.votes[m.from] === m.pick) return;
      G.votes[m.from] = m.pick;
      A.sfx('pick');
      save(); renderVote();
      if (Object.keys(G.votes).length >= MLT.activePlayers(G, G.players, 40000).length) {
        setTimeout(function () { if (G.phase === 'vote') doReveal(); }, 700);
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
    G.total = parseInt($('#rounds').value, 10) || G.total || 8;
    var s = parseInt($('#secs').value, 10);
    if (!isNaN(s)) G.secs = s;
    G.round = 0;
    G.usedCrimes = [];
    G.suspectBag = [];
    G.lastSuspectId = null;
    G.history = [];
    G.players.forEach(function (p) { p.pts = 0; });
    startRound();
  }

  function startRound() {
    G.item = pickItem();
    G.suspectId = nextSuspect();
    G.questions = [];
    G.answers = {};
    G.votes = {};
    G.phase = 'ask';
    G.endsAt = G.secs > 0 ? Date.now() + G.secs * 1000 : null;
    save();
    show('ask');
    renderAsk();
    broadcast(true);
    runClock();
    sendSecret();
    A.sfx('start');
    A.music('round');
  }

  /* MQTT here is fire-and-forget (QoS 0, no retry) — a single private
     "you're the suspect" message can simply vanish if the suspect's phone
     is mid-reconnect at that instant. Since the room's public state never
     reveals who the suspect is (that would spoil the whole round), the
     usual "my client noticed it's missing a secret, ask the host to
     resend" recovery other secret-role games use doesn't apply here: there
     is no public field for a client to compare itself against. Resending
     the same message a couple of times over the next second and a half is
     a cheap, self-contained way to shrink that window — the player side
     treats a repeat as a no-op (it just re-sets the same values). */
  function sendSecret() {
    var round = G.round, suspectId = G.suspectId;
    function fire() {
      if (G.phase !== 'ask' || G.round !== round || G.suspectId !== suspectId) return;
      if (bus && suspectId) bus.send({ t: 'secret', to: suspectId, round: round, crime: G.item.secret });
    }
    fire();
    setTimeout(fire, 500);
    setTimeout(fire, 1500);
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
        if (G.phase === 'ask') lockQuestions();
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
      G.secs = G.prevSecs || 30;
      if (G.phase === 'ask') G.endsAt = Date.now() + G.secs * 1000;
    }
    if (G.phase === 'ask') runClock();
    save(); renderAsk(); broadcast(true);
  }

  function lockQuestions() {
    if (G.phase !== 'ask') return;
    clearInterval(clockTimer);
    moveToGrill();
  }

  function moveToGrill() {
    if (!G.questions.length) { moveToVote(); return; }
    G.phase = 'grill';
    G.endsAt = null;
    save();
    show('grill');
    renderGrill();
    broadcast(true);
    A.sfx('reveal');
  }

  var voteClockTimer = null;
  function runVoteClock() {
    clearInterval(voteClockTimer);
    var clock = $('#voteClock');
    var endsAt = G.endsAt;
    var span = VOTE_SECS * 1000;
    function tick() {
      var left = endsAt - Date.now();
      if (left <= 0) {
        clearInterval(voteClockTimer);
        clock.textContent = '0';
        clock.classList.remove('urgent');
        $('#voteFill').style.width = '0%';
        if (G.phase === 'vote') doReveal();
        return;
      }
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5200);
      $('#voteFill').style.width = Math.max(0, (left / span) * 100) + '%';
    }
    tick();
    voteClockTimer = setInterval(tick, 200);
  }

  function moveToVote() {
    G.phase = 'vote';
    G.votes = {};
    G.endsAt = Date.now() + VOTE_SECS * 1000;
    save();
    show('vote');
    renderVote();
    broadcast(true);
    runVoteClock();
    A.sfx('reveal');
  }

  function skipRound() {
    if (G.phase !== 'ask') return;
    clearInterval(clockTimer);
    startRound();
  }

  function doReveal() {
    clearInterval(voteClockTimer);
    G.phase = 'reveal';
    G.endsAt = null;
    var correctVoters = [], wrongVoters = [];
    Object.keys(G.votes).forEach(function (voter) {
      if (G.votes[voter] === G.suspectId) correctVoters.push(voter);
      else wrongVoters.push(voter);
    });
    var totalVoters = Object.keys(G.votes).length;
    correctVoters.forEach(function (id) { var p = playerById(id); if (p) p.pts += 1; });
    var suspect = playerById(G.suspectId);
    if (suspect) suspect.pts += wrongVoters.length;
    G.history.push({
      crime: G.item, suspectId: G.suspectId, questions: G.questions, answers: G.answers,
      votes: G.votes, correctVoters: correctVoters, wrongVoters: wrongVoters, totalVoters: totalVoters
    });
    save();
    show('reveal');
    renderReveal();
    broadcast(true);
    A.music('lobby');
    A.sfx('reveal');
    if (correctVoters.length > 0) setTimeout(function () { A.sfx('winner'); }, 950);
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

  function playAgain() {
    G.phase = 'lobby';
    G.round = 0; G.usedCrimes = []; G.suspectBag = []; G.lastSuspectId = null; G.item = null; G.suspectId = null;
    G.questions = []; G.answers = {}; G.votes = {}; G.endsAt = null; G.history = [];
    G.players.forEach(function (p) { p.pts = 0; });
    save();
    show('lobby'); renderLobby(); renderPacks(); broadcast(true);
    A.music('lobby');
  }

  /* ------------------------------------------------------------------ */
  /* awards                                                              */
  /* ------------------------------------------------------------------ */
  function computeAwards() {
    if (G.players.length < 3 || !G.history.length) return [];
    var caught = {}, fooled = {};
    G.history.forEach(function (h) {
      h.correctVoters.forEach(function (id) { caught[id] = (caught[id] || 0) + 1; });
      fooled[h.suspectId] = (fooled[h.suspectId] || 0) + h.wrongVoters.length;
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
    var detective = topOf(caught);
    if (detective) {
      awards.push({ t: 'Best Detective', p: detective.id, c: '#22e6ff',
        d: 'Caught the suspect ' + detective.n + (detective.n === 1 ? ' time' : ' times') });
    }
    var liar = topOf(fooled);
    if (liar) {
      awards.push({ t: 'Smoothest Liar', p: liar.id, c: '#ff2d95',
        d: 'Fooled ' + liar.n + ' vote' + (liar.n === 1 ? '' : 's') + ' under interrogation' });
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

  function renderPacks() {
    var box = $('#packs');
    if (!box) return;
    box.innerHTML = '';
    MLT.ALIBI_PACKS.forEach(function (p) {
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
      ? avail + ' crime' + (avail === 1 ? '' : 's') + ' ready' + (G.packs.length ? ' · ' + G.packs.length + ' pack' + (G.packs.length > 1 ? 's' : '') : '')
      : 'Pick at least one pack.';
  }

  function renderLobby() {
    MLT.Ambient.start('alibi');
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
    $('#btnStart').disabled = G.players.length < 3 || !poolFromPacks().length;
    $('#lobbyHint').textContent = G.players.length < 3
      ? 'Waiting for people to join… you need at least 3.'
      : !poolFromPacks().length
        ? 'Pick at least one crime pack in Settings.'
        : 'Everyone in? Hit start.';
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
      ? nameOf(G.host) + "'s phone can now run the round — you can walk away from this screen."
      : 'Tap a name to hand the game controls to that phone.';
  }

  function renderAsk() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    $('#askProgress').textContent = 'Round ' + (G.round + 1) + ' / ' + G.total;
    $('#askCrime').textContent = G.item ? G.item.vague : '—';
    var n = G.questions.length, total = askers().length;
    $('#askCount').textContent = n;
    $('#askTotal').textContent = total;
    $('#secsNow').textContent = G.secs > 0 ? G.secs + 's to write a question' : 'no countdown';
    $('#btnNoTimer').textContent = G.secs > 0 ? 'No timer' : 'Timer on';
    $('#btnMinus').disabled = !(G.secs > 5);

    var box = $('#askPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      var asked = G.questions.some(function (q) { return q.from === p.id; });
      box.appendChild(el('span', { class: 'chip' + (asked ? ' voted' : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name })
      ]));
    });
  }

  function renderGrill() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    $('#grillProgress').textContent = 'Round ' + (G.round + 1) + ' / ' + G.total;
    $('#grillCrime').textContent = G.item ? G.item.vague : '—';
    var box = $('#grillQA');
    box.innerHTML = '';
    G.questions.forEach(function (q, i) {
      var answered = !!G.answers[q.id];
      box.appendChild(el('div', { class: 'alibi-qa' + (answered ? ' answered' : '') }, [
        el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text }),
        el('div', { class: 'alibi-a', text: answered ? G.answers[q.id] : 'Waiting on the suspect…' })
      ]));
    });
    var n = Object.keys(G.answers).length;
    $('#grillCount').textContent = n;
    $('#grillTotal').textContent = G.questions.length;
  }

  function renderVote() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    $('#voteProgress').textContent = 'Round ' + (G.round + 1) + ' / ' + G.total;
    $('#voteCrime').textContent = G.item ? G.item.vague : '—';
    var box = $('#voteQA');
    box.innerHTML = '';
    G.questions.forEach(function (q, i) {
      box.appendChild(el('div', { class: 'alibi-qa answered' }, [
        el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text }),
        el('div', { class: 'alibi-a', text: G.answers[q.id] || '—' })
      ]));
    });
    $('#voteCount').textContent = Object.keys(G.votes).length;
    $('#voteTotal').textContent = G.players.length;
  }

  function renderReveal() {
    document.documentElement.style.setProperty('--accent', ACCENT);
    var h = G.history[G.history.length - 1];
    if (!h) return;
    $('#revealCrime').textContent = h.crime ? h.crime.secret : '—';
    $('#revealSuspect').textContent = nameOf(h.suspectId);

    var qa = $('#revealQA');
    qa.innerHTML = '';
    (h.questions || []).forEach(function (q, i) {
      qa.appendChild(el('div', { class: 'alibi-qa answered' }, [
        el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text + ' — asked by ' + nameOf(q.from) }),
        el('div', { class: 'alibi-a', text: h.answers[q.id] || '—' })
      ]));
    });

    var box = $('#revealVotes');
    box.innerHTML = '';
    Object.keys(h.votes).forEach(function (voter) {
      var pick = h.votes[voter];
      var correct = pick === h.suspectId;
      box.appendChild(el('div', { class: 'alibi-voterow' + (correct ? ' right' : '') }, [
        el('span', { text: nameOf(voter) }),
        el('span', { class: 'tiny', text: '→ ' + nameOf(pick) }),
        el('span', { class: 'tag', style: 'color:' + (correct ? '#3dff9e' : '#ff2d95'), text: correct ? 'caught them' : 'fooled' })
      ]));
    });

    $('#revealSummary').textContent = h.totalVoters === 0
      ? 'Nobody voted this round.'
      : h.correctVoters.length + ' of ' + h.totalVoters + ' caught ' + nameOf(h.suspectId);
    $('#revealProgress').textContent = 'Round ' + (G.round + 1) + ' / ' + G.total;
    $('#btnNext').textContent = (G.round + 1 >= G.total) ? 'Final standings' : 'Next round';
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); }, awards: computeAwards() });
    document.documentElement.style.setProperty('--accent', '#ffd23f');
    var sorted = G.players.slice().sort(function (a, b) { return b.pts - a.pts; });
    MLT.renderPodium($('#podium'), sorted, {
      score: function (p) { return p.pts + (p.pts === 1 ? ' point' : ' points'); },
      colorIdx: function (p) { return indexOfPlayer(p.id); },
      onWinnerRevealed: function () {
        MLT.confetti(sorted.slice(0, 3).map(function (p) { return MLT.colorFor(indexOfPlayer(p.id)); }));
        MLT.Celebrate.alibi();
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
      ? sorted[0].name + " got away with it"
      : 'Final standings';
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'ask') renderAsk();
    else if (G.phase === 'grill') renderGrill();
    else if (G.phase === 'vote') renderVote();
    else if (G.phase === 'reveal') renderReveal();
    else renderFinal();
  }

  /* ------------------------------------------------------------------ */
  /* tester mode — bot "players" that act through the same onBusMessage  */
  /* a real alibi-player.js would hit. See MLT.startBotLoop in ui.js.     */
  /* ------------------------------------------------------------------ */
  var BOT_QUESTIONS = [
    'Where were you at the time?', 'Can anyone back up your story?', 'Why are you sweating?',
    'What were you wearing?', 'Who else knew about this?', 'Why didn\'t you say anything sooner?',
    'What time did you get there?', 'Did you touch anything?', 'Why do you look so calm about this?'
  ];
  var BOT_ANSWERS = [
    'I was nowhere near that, honestly.', 'I plead the fifth, respectfully.',
    'That\'s a very specific accusation.', 'I was absolutely somewhere else at the time.',
    'Ask my alibi — oh wait.', 'I have no comment at this time.',
    'Circumstantial, at best.', 'I refuse to answer on principle.'
  ];
  function botQuestion() { return BOT_QUESTIONS[Math.floor(Math.random() * BOT_QUESTIONS.length)]; }
  function botAnswer() { return BOT_ANSWERS[Math.floor(Math.random() * BOT_ANSWERS.length)]; }

  function botPickVote(bot) {
    var options = G.players.filter(function (p) { return p.id !== bot.id; });
    if (!options.length) return null;
    if (Math.random() < 0.45 && G.suspectId) {
      var s = playerById(G.suspectId);
      if (s && s.id !== bot.id) return s.id;
    }
    return options[Math.floor(Math.random() * options.length)].id;
  }

  function botAct() {
    if (!G || !G.testerMode) return;
    var bots = G.players.filter(function (p) { return p.isBot; });
    if (!bots.length) return;
    if (G.phase === 'ask') {
      bots.forEach(function (bot) {
        if (bot.id === G.suspectId) return;
        if (G.questions.some(function (q) { return q.from === bot.id; })) return;
        if (Math.random() > 0.5) return;
        onBusMessage({ t: 'question', from: bot.id, round: G.round, text: botQuestion() });
      });
    } else if (G.phase === 'grill') {
      if (bots.some(function (b) { return b.id === G.suspectId; })) {
        G.questions.forEach(function (q) {
          if (G.answers[q.id]) return;
          if (Math.random() > 0.5) return;
          onBusMessage({ t: 'answer', from: G.suspectId, round: G.round, qid: q.id, text: botAnswer() });
        });
      }
    } else if (G.phase === 'vote') {
      bots.forEach(function (bot) {
        if (G.votes[bot.id]) return;
        if (Math.random() > 0.45) return;
        var pick = botPickVote(bot);
        if (pick) onBusMessage({ t: 'vote', from: bot.id, round: G.round, pick: pick });
      });
    }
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
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'alibi', bus: bus, G: G }, startGame); });
  $('#packAll').addEventListener('click', function () {
    G.packs = MLT.ALIBI_PACKS.map(function (p) { return p.id; });
    save(); renderPacks(); renderLobby();
  });
  $('#packNone').addEventListener('click', function () { G.packs = []; save(); renderPacks(); renderLobby(); });
  $('#rounds').addEventListener('change', function () {
    G.total = parseInt($('#rounds').value, 10) || G.total || 8;
    save();
  });
  $('#secs').addEventListener('change', function () {
    var v = parseInt($('#secs').value, 10);
    G.secs = isNaN(v) ? 30 : v;
    save();
  });
  $('#btnMinus').addEventListener('click', function () { adjustTimer(-5); });
  $('#btnPlus').addEventListener('click', function () { adjustTimer(5); });
  $('#btnNoTimer').addEventListener('click', toggleNoTimer);
  $('#btnLock').addEventListener('click', lockQuestions);
  $('#btnSkip').addEventListener('click', skipRound);
  $('#btnForceVote').addEventListener('click', function () { if (G.phase === 'grill') moveToVote(); });
  $('#btnRevealNow').addEventListener('click', function () { if (G.phase === 'vote') doReveal(); });
  $('#btnNext').addEventListener('click', nextRound);
  $('#btnAgain').addEventListener('click', playAgain);
  $('#btnHome').addEventListener('click', newRoom);

  $('#rounds').value = String(G.total);
  if ($('#rounds').selectedIndex < 0) $('#rounds').value = '8';
  if (PLAYLIST_MODE) {
    var firstOpt = $('#rounds').options[0];
    if (firstOpt) { $('#rounds').value = firstOpt.value; }
    $('#rounds').dispatchEvent(new Event('change'));
  }
  $('#secs').value = String(G.secs);
  if ($('#secs').selectedIndex < 0) $('#secs').value = '30';

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase());
  else if (wantNew) newRoom();
  else if (saved && (saved.phase === 'ask' || saved.phase === 'grill' || saved.phase === 'vote' || saved.phase === 'reveal')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__ALG = G;
})();
