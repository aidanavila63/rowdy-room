(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'sbt.host.v1';
  var SB = MLT.Saboteur;
  var ROUND_SECONDS = 20;
  var VOTE_SECONDS = 25;
  var VOTE_EVERY = 3;

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      roundCount: 8, roundIndex: -1, questions: [],
      players: [], saboteurId: null,
      teamScore: 0, quota: 0,
      current: null, vote: null, recap: [], voteLog: [], result: null,
      host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.questions) G.questions = [];
  if (!G.recap) G.recap = [];
  if (!G.voteLog) G.voteLog = [];
  if (G.teamScore === undefined) G.teamScore = 0;
  if (G.quota === undefined) G.quota = 0;
  if (!G.roundCount) G.roundCount = 8;
  if (G.roundIndex === undefined) G.roundIndex = -1;
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.lastSeenAt) G.lastSeenAt = {};
  if (G.vis !== 'public' && G.vis !== 'private') G.vis = 'public';
  if (!G.pending) G.pending = [];
  save();

  var wantNew = MLT.qs('new') === '1';
  var wantVis = MLT.qs('vis');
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

  var dir = null;
  var announceTimer = null;
  function announceNow() {
    if (!dir) return;
    MLT.announceRoom(dir, { code: G.code, slug: 'saboteur', vis: G.vis, n: G.players.length });
  }
  function startAnnouncing() {
    if (dir) dir.close();
    dir = MLT.createDirectory();
    announceNow();
    clearInterval(announceTimer);
    announceTimer = setInterval(announceNow, 20000);
  }
  function stopAnnouncing(clearListing) {
    clearInterval(announceTimer);
    announceTimer = null;
    if (clearListing && dir) MLT.clearRoomAnnounce(dir, G.code);
    if (dir) { dir.close(); dir = null; }
  }

  function teardownBus(announce) {
    stopAnnouncing(true);
    if (bus) {
      if (announce) bus.send({ t: 'closed' });
      bus.clearState();
      bus.close();
      bus = null;
    }
  }

  function newRoom(forceCode, vis) {
    teardownBus(true);
    clearInterval(clockTimer);
    G.code = (typeof forceCode === 'string' && /^[A-Z0-9]{4}$/.test(forceCode)) ? forceCode : randomCode();
    G.vis = (vis === 'public' || vis === 'private') ? vis : (G.vis || 'public');
    G.seq = 0;
    G.phase = 'lobby';
    G.roundIndex = -1;
    G.questions = [];
    G.players = [];
    G.pending = [];
    G.saboteurId = null;
    G.teamScore = 0;
    G.quota = 0;
    G.current = null;
    G.vote = null;
    G.recap = [];
    G.voteLog = [];
    G.result = null;
    G.host = null;
    G.lastCmd = 0;
    G.lastActivity = Date.now();
    G.lastSeenAt = {};
    save();
    connect();
    startAnnouncing();
    show('lobby');
    renderLobby();
    makeQR();
    broadcast(true);
    A.ready();
    A.music('lobby');
  }

  function closeRoom(reason) {
    teardownBus(true);
    clearInterval(clockTimer);
    MLT.store(SAVE, null);
    saved = null;
    G = blankGame();
    save();
    window.__G = G;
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
    startAnnouncing();
    show(G.phase === 'lobby' ? 'lobby' : G.phase === 'final' ? 'final' : 'table');
    renderAll();
    makeQR();
    if (G.phase === 'round' || G.phase === 'vote') runClock();
    broadcast(true);
    A.ready();
    A.music(G.phase === 'lobby' ? 'lobby' : 'round');
  }

  function openStart() {
    show('start');
    var resumable = !!(saved && saved.code && (saved.players.length || saved.phase !== 'lobby'));
    $('#btnResume').classList.toggle('hidden', !resumable);
    if (resumable) {
      var n = saved.players.length;
      $('#btnResume').textContent = 'Resume room ' + saved.code + ' · ' + n + ' player' + (n === 1 ? '' : 's');
      $('#startHint').textContent = 'Creating a new room clears the players and the score. Nothing carries over either way.';
    } else {
      $('#startHint').textContent = '';
    }
  }

  var broadcast = MLT.createBroadcaster({
    debounceMs: 200,
    publish: function () {
      if (!bus) return;
      G.seq++;
      G.lastActivity = Date.now();
      save();
      bus.sendState({ t: 'state', seq: G.seq, now: Date.now(), s: publicState() });
      announceNow();
    }
  });

  function publicState() {
    var s = {
      phase: G.phase,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color }; }),
      host: G.host || null,
      teamScore: G.teamScore, quota: G.quota,
      roundIndex: G.roundIndex, roundCount: G.roundCount
    };
    if (G.phase === 'round' || G.phase === 'reveal') {
      s.question = { q: G.current.question.q, options: G.current.question.options };
      s.startedAt = G.current.startedAt;
      s.endsAt = G.current.endsAt;
      s.answeredCount = Object.keys(G.current.answers).length;
      if (G.phase === 'reveal') {
        s.correctIndex = G.current.question.correctIndex;
        s.correctCount = G.current.correctCount;
      }
    } else if (G.phase === 'vote' || G.phase === 'voteresult') {
      s.startedAt = G.vote.startedAt;
      s.endsAt = G.vote.endsAt;
      s.votedCount = Object.keys(G.vote.votes).length;
      if (G.phase === 'voteresult') {
        s.topName = nameOf(G.vote.topId);
        s.topCount = G.vote.topCount;
        s.caught = G.vote.caught;
      }
    } else if (G.phase === 'final') {
      s.result = G.result;
      s.copy = SB.RESULT_COPY[G.result] || { title: '—', blurb: '' };
      s.saboteurName = nameOf(G.saboteurId);
      s.recap = G.recap;
      s.voteLog = G.voteLog;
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

  function indexOfPending(id) {
    for (var i = 0; i < G.pending.length; i++) if (G.pending[i].id === id) return i;
    return -1;
  }
  function admitPending(id) {
    var i = indexOfPending(id);
    if (i < 0) return;
    var q = G.pending[i];
    G.pending.splice(i, 1);
    if (G.players.length >= 10) { if (bus) bus.send({ t: 'full', to: id }); save(); renderLobby(); return; }
    G.players.push({ id: q.id, name: q.name, pts: 0, emoji: q.emoji || '', color: q.color || '' });
    A.sfx('join');
    save(); renderAll(); broadcast(true);
  }
  function declinePending(id) {
    var i = indexOfPending(id);
    if (i < 0) return;
    G.pending.splice(i, 1);
    if (bus) bus.send({ t: 'declined', to: id });
    save(); renderLobby();
  }

  /* ------------------------------------------------------------------ */
  function startGame() {
    MLT.Ambient.stop();
    if (G.players.length < 3) return;
    G.roundCount = parseInt($('#roundCount').value, 10) || 8;
    G.questions = SB.pickQuestions(G.roundCount);
    G.roundCount = G.questions.length; /* in case the bank is smaller than asked */
    G.saboteurId = G.players[Math.floor(Math.random() * G.players.length)].id;
    G.teamScore = 0;
    G.quota = SB.computeQuota(G.roundCount, G.players.length);
    G.roundIndex = -1;
    G.recap = [];
    G.voteLog = [];
    G.result = null;
    save();
    A.ready();
    A.sfx('start');
    A.music('round');
    G.players.forEach(function (p) {
      if (bus) bus.send({ t: 'role', to: p.id, isSaboteur: p.id === G.saboteurId });
    });
    nextRound();
  }

  function allAnswered() {
    return G.current && Object.keys(G.current.answers).length >= G.players.length;
  }
  function allVoted() {
    return G.vote && Object.keys(G.vote.votes).length >= G.players.length;
  }

  function nextRound() {
    clearInterval(clockTimer);
    G.roundIndex++;
    if (G.roundIndex >= G.roundCount) { finishGame('saboteur_win'); return; }
    var q = G.questions[G.roundIndex];
    G.current = { question: q, answers: {}, startedAt: Date.now(), endsAt: Date.now() + ROUND_SECONDS * 1000, correctCount: 0 };
    G.vote = null;
    G.phase = 'round';
    save();
    show('table');
    renderTable();
    broadcast(true);
    if (bus) bus.send({ t: 'inside', to: G.saboteurId, roundIndex: G.roundIndex, correctIndex: q.correctIndex });
    runClock();
  }

  function revealRound() {
    if (G.phase !== 'round' || !G.current) return;
    clearInterval(clockTimer);
    var q = G.current.question;
    var correctCount = 0;
    G.players.forEach(function (p) { if (G.current.answers[p.id] === q.correctIndex) correctCount++; });
    G.current.correctCount = correctCount;
    G.teamScore += correctCount;
    G.recap.push({ index: G.roundIndex, q: q.q, correctText: q.options[q.correctIndex], correctCount: correctCount, playerCount: G.players.length });
    G.phase = 'reveal';
    save();
    show('table');
    renderTable();
    broadcast(true);
    A.sfx(correctCount >= Math.ceil(G.players.length * 0.6) ? 'winner' : 'reveal');
  }

  function startVote() {
    clearInterval(clockTimer);
    G.vote = { votes: {}, startedAt: Date.now(), endsAt: Date.now() + VOTE_SECONDS * 1000, topId: null, topCount: 0, caught: false };
    G.phase = 'vote';
    save();
    show('table');
    renderTable();
    broadcast(true);
    A.sfx('hurry');
    runClock();
  }

  function resolveVote() {
    if (G.phase !== 'vote' || !G.vote) return;
    clearInterval(clockTimer);
    var ids = G.players.map(function (p) { return p.id; });
    var t = SB.tallyVotes(G.vote.votes, ids);
    var majority = Math.floor(G.players.length / 2) + 1;
    var caught = t.topId !== null && t.topCount >= majority && t.topId === G.saboteurId;
    G.vote.topId = t.topId;
    G.vote.topCount = t.topCount;
    G.vote.caught = caught;
    G.voteLog.push({ afterRound: G.roundIndex + 1, topName: nameOf(t.topId), topCount: t.topCount, caught: caught });
    G.phase = 'voteresult';
    save();
    show('table');
    renderTable();
    broadcast(true);
    A.sfx(caught ? 'winner' : 'buzz');
  }

  function advance() {
    if (G.phase === 'reveal') {
      if (G.teamScore >= G.quota) { finishGame('quota'); return; }
      if (G.roundIndex + 1 >= G.roundCount) { finishGame('saboteur_win'); return; }
      if ((G.roundIndex + 1) % VOTE_EVERY === 0) { startVote(); return; }
      nextRound();
    } else if (G.phase === 'voteresult') {
      if (G.vote.caught) { finishGame('busted'); return; }
      if (G.roundIndex + 1 >= G.roundCount) { finishGame('saboteur_win'); return; }
      nextRound();
    }
  }

  function finishGame(result) {
    clearInterval(clockTimer);
    G.phase = 'final';
    G.result = result;
    save();
    show('final');
    renderFinal();
    broadcast(true);
    A.sfx(result === 'saboteur_win' ? 'buzz' : 'gameover');
    A.music(result === 'saboteur_win' ? null : 'victory');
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
        save(); renderAll(); broadcast(true);
        if (G.phase !== 'lobby' && G.phase !== 'final' && G.saboteurId) {
          if (bus) bus.send({ t: 'role', to: p.id, isSaboteur: p.id === G.saboteurId });
          if ((G.phase === 'round' || G.phase === 'reveal') && m.from === G.saboteurId && G.current) {
            bus.send({ t: 'inside', to: m.from, roundIndex: G.roundIndex, correctIndex: G.current.question.correctIndex });
          }
        }
        return;
      }
      if (G.players.length >= 10) {
        if (bus) bus.send({ t: 'full', to: m.from });
        return;
      }
      if (G.phase !== 'lobby') {
        if (bus) bus.send({ t: 'full', to: m.from });
        return;
      }
      if (G.vis === 'private') {
        var already = G.pending.some(function (q) { return q.id === m.from; });
        if (!already) {
          G.pending.push({ id: m.from, name: String(m.name).slice(0, 18), emoji: m.emoji || '', color: m.color || '' });
          save(); renderLobby();
        }
        if (bus) bus.send({ t: 'pending', to: m.from });
        return;
      }
      G.players.push({ id: m.from, name: String(m.name).slice(0, 18), pts: 0, emoji: m.emoji || '', color: m.color || '' });
      A.sfx('join');
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        var wasSaboteur = G.phase !== 'lobby' && G.phase !== 'final' && m.from === G.saboteurId;
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.current && G.current.answers[m.from] !== undefined) delete G.current.answers[m.from];
        if (G.vote && G.vote.votes[m.from] !== undefined) delete G.vote.votes[m.from];
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (wasSaboteur) { finishGame('abandoned'); return; }
        if (G.phase === 'round' && allAnswered()) { revealRound(); return; }
        if (G.phase === 'vote' && allVoted()) { resolveVote(); return; }
        renderAll(); broadcast(true);
      } else {
        var pi = indexOfPending(m.from);
        if (pi >= 0) { G.pending.splice(pi, 1); save(); renderLobby(); }
      }

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      if (m.do === 'start' && G.phase === 'lobby' && G.players.length >= 3) startGame();
      else if (m.do === 'next' && (G.phase === 'reveal' || G.phase === 'voteresult')) advance();
      else if (m.do === 'again' && G.phase === 'final') resetToLobby();

    } else if (m.t === 'answer') {
      if (G.phase !== 'round' || !G.current) return;
      if (!playerById(m.from)) return;
      if (G.current.answers[m.from] !== undefined) return;
      if (typeof m.index !== 'number' || m.index < 0 || m.index > 3) return;
      G.current.answers[m.from] = m.index;
      if (allAnswered()) revealRound();
      else broadcast(false);

    } else if (m.t === 'vote') {
      if (G.phase !== 'vote' || !G.vote) return;
      if (!playerById(m.from) || !playerById(m.target)) return;
      if (m.from === m.target) return;
      if (G.vote.votes[m.from] !== undefined) return;
      G.vote.votes[m.from] = m.target;
      if (allVoted()) resolveVote();
      else broadcast(false);
    }
  }

  function resetToLobby() {
    G.phase = 'lobby';
    G.roundIndex = -1; G.questions = []; G.saboteurId = null;
    G.teamScore = 0; G.quota = 0; G.current = null; G.vote = null;
    G.recap = []; G.voteLog = []; G.result = null;
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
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
      if (window.QRCode) new QRCode(box, { text: joinUrl(), width: 164, height: 164, colorDark: '#05040e', colorLight: '#ffffff' });
    } catch (e) {}
  }

  function renderLobby() {
    MLT.Ambient.start('saboteur');
    var tiles = $('#codeText');
    if (tiles.textContent !== G.code) {
      tiles.innerHTML = '';
      G.code.split('').forEach(function (ch) { tiles.appendChild(el('span', { class: 'codechar', text: ch })); });
    }
    $('#joinUrl').textContent = joinUrl().replace(/^https?:\/\//, '');

    var visBtn = $('#visToggle');
    if (visBtn) visBtn.textContent = G.vis === 'public' ? '🌐 Public — tap to make private' : '🔒 Private — tap to make public';

    var knockBox = $('#knockBox');
    if (knockBox) {
      knockBox.classList.toggle('hidden', !G.pending.length);
      var klist = $('#knockList');
      klist.innerHTML = '';
      G.pending.forEach(function (q) {
        klist.appendChild(el('div', { class: 'chip' }, [
          el('span', { text: q.name }),
          el('button', { class: 'ghost mini', text: 'Let in', onclick: function () { admitPending(q.id); } }),
          el('button', { class: 'ghost mini danger', text: 'Decline', onclick: function () { declinePending(q.id); } })
        ]));
      });
    }

    var box = $('#lobbyPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      var kids = [avatar(p.name, i, null, p), el('span', { text: p.name })];
      if (G.host === p.id) kids.push(el('span', { class: 'tag', text: '· remote' }));
      box.appendChild(el('span', { class: 'chip' + (G.host === p.id ? ' remote' : '') }, kids));
    });
    renderHostPick();
    $('#pcount').textContent = '(' + G.players.length + ')';
    $('#btnStart').disabled = G.players.length < 3;
    $('#lobbyHint').textContent = G.players.length < 3
      ? 'Waiting for people to join… you need at least 3 (best with 4-5).'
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
        onclick: function () { G.host = (G.host === p.id) ? null : p.id; save(); renderLobby(); broadcast(true); }
      }));
    });
    if (G.host) {
      wrap.appendChild(el('button', { class: 'ghost mini', text: 'None', onclick: function () { G.host = null; save(); renderLobby(); broadcast(true); } }));
    }
    $('#hostPickHint').textContent = G.host
      ? nameOf(G.host) + "'s phone can now drive the room — you can walk away from this screen."
      : 'Tap a name to hand control to that phone.';
  }

  function renderTable() {
    $('#roundProgress').textContent = 'Round ' + (G.roundIndex + 1) + ' / ' + G.roundCount;
    $('#scorePill').textContent = G.teamScore + ' / ' + G.quota + ' pts';

    var isRound = G.phase === 'round' || G.phase === 'reveal';
    var isVote = G.phase === 'vote' || G.phase === 'voteresult';
    $('#questionBox').classList.toggle('hidden', !isRound);
    $('#voteBox').classList.toggle('hidden', !isVote);

    if (isRound) {
      $('#questionText').textContent = G.current.question.q;
      var optBox = $('#optionList');
      optBox.innerHTML = '';
      G.current.question.options.forEach(function (opt, i) {
        var correct = G.phase === 'reveal' && i === G.current.question.correctIndex;
        optBox.appendChild(el('div', { class: 'sbt-option' + (correct ? ' correct' : '') }, [
          el('span', { text: opt })
        ]));
      });
      $('#answeredCount').textContent = Object.keys(G.current.answers).length + ' / ' + G.players.length + ' answered';
      $('#revealLine').classList.toggle('hidden', G.phase !== 'reveal');
      if (G.phase === 'reveal') {
        $('#revealLine').textContent = G.current.correctCount + ' / ' + G.players.length + ' got it right — +' + G.current.correctCount + ' to the quota';
      }
      $('#btnNext').classList.toggle('hidden', G.phase !== 'reveal');
      $('#btnNext').textContent = (G.teamScore >= G.quota || (G.roundIndex + 1 >= G.roundCount)) ? 'See final results' : (((G.roundIndex + 1) % VOTE_EVERY === 0) ? 'Call a vote' : 'Next question');
    }

    if (isVote) {
      $('#votedCount').textContent = Object.keys(G.vote.votes).length + ' / ' + G.players.length + ' voted';
      $('#voteResultLine').classList.toggle('hidden', G.phase !== 'voteresult');
      if (G.phase === 'voteresult') {
        $('#voteResultLine').textContent = G.vote.caught
          ? '🎉 The room voted out ' + nameOf(G.vote.topId) + ' — and got it right!'
          : 'Most votes went to ' + nameOf(G.vote.topId) + ' (' + G.vote.topCount + ') — not enough to convict. The saboteur is still among you.';
      }
      $('#btnNext').classList.toggle('hidden', G.phase !== 'voteresult');
      $('#btnNext').textContent = G.vote.caught ? 'See final results' : ((G.roundIndex + 1 >= G.roundCount) ? 'See final results' : 'Next question');
    }

    var box = $('#tablePlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' }, [avatar(p.name, i, null, p), el('span', { text: p.name })]));
    });
  }

  var clockTimer = null;
  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#clock');
    function tick() {
      var endsAt = G.phase === 'round' ? (G.current && G.current.endsAt) : (G.phase === 'vote' ? (G.vote && G.vote.endsAt) : null);
      if (!endsAt) { clock.textContent = ''; return; }
      var left = Math.max(0, endsAt - Date.now());
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5000);
      if (left <= 0) {
        if (G.phase === 'round') revealRound();
        else if (G.phase === 'vote') resolveVote();
        return;
      }
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var copy = SB.RESULT_COPY[G.result] || { title: '—', blurb: '' };
    $('#finalTitle').textContent = copy.title;
    $('#finalSub').textContent = copy.blurb + ' Final score: ' + G.teamScore + ' / ' + G.quota + '. The saboteur was ' + nameOf(G.saboteurId) + '.';
    if (G.result !== 'saboteur_win') MLT.confetti(['#22e6ff', '#9d6bff', '#ffd23f']);
    MLT.Celebrate.saboteur();

    var box = $('#recap');
    box.innerHTML = '';
    G.recap.forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: r.q + ' — ' + r.correctText }),
        el('span', { class: 'tiny', text: r.correctCount + ' / ' + r.playerCount + ' right' })
      ]));
    });
    G.voteLog.forEach(function (v) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: 'Vote after round ' + v.afterRound + ': ' + v.topName + ' (' + v.topCount + ' votes)' }),
        el('span', { class: 'tiny', text: v.caught ? 'Caught!' : 'Not enough' })
      ]));
    });
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'final') renderFinal();
    else renderTable();
  }

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */
  $('#btnCreate').addEventListener('click', newRoom);
  $('#btnResume').addEventListener('click', enterRoom);
  if ($('#visToggle')) {
    $('#visToggle').addEventListener('click', function () {
      G.vis = G.vis === 'public' ? 'private' : 'public';
      save(); renderLobby(); announceNow();
    });
  }
  $('#toggleTester').addEventListener('click', function (e) {
    e.preventDefault();
    $('#testerBox').classList.remove('hidden');
    $('#testerCode').focus();
  });
  $('#testerCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#btnTester').click(); });
  $('#btnTester').addEventListener('click', function () {
    var n = MLT.parseTesterCode($('#testerCode').value);
    if (n === null) { MLT.toast('Not a recognized code'); return; }
    newRoom();
    MLT.toast('Tester mode isn\u2019t wired up for Secret Saboteur yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'saboteur', bus: bus, G: G }, startGame); });
  $('#btnNext').addEventListener('click', advance);
  $('#btnAgain').addEventListener('click', resetToLobby);
  $('#btnHome').addEventListener('click', newRoom);

  $('#roundCount').value = String(G.roundCount);

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && (saved.phase === 'round' || saved.phase === 'reveal' || saved.phase === 'vote' || saved.phase === 'voteresult')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
