(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'hnb.host.v1';

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      turnsPerPlayer: 2, secs: 60,
      order: [], turnIndex: -1, totalTurns: 0, usedItems: [],
      current: null, lastTurn: null, scores: {},
      players: [], host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.scores) G.scores = {};
  if (!G.usedItems) G.usedItems = [];
  if (!G.order) G.order = [];
  if (G.turnIndex === undefined) G.turnIndex = -1;
  if (!G.totalTurns) G.totalTurns = 0;
  if (!G.turnsPerPlayer) G.turnsPerPlayer = 2;
  if (!G.secs) G.secs = 60;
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
    MLT.announceRoom(dir, { code: G.code, slug: 'hanabi', vis: G.vis, n: G.players.length });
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
    G.order = [];
    G.turnIndex = -1;
    G.totalTurns = 0;
    G.usedItems = [];
    G.current = null;
    G.lastTurn = null;
    G.scores = {};
    G.players = [];
    G.pending = [];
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
    show(G.phase === 'turn' || G.phase === 'turnEnd' ? 'turn' : G.phase === 'final' ? 'final' : 'lobby');
    renderAll();
    makeQR();
    if (G.phase === 'turn') runClock();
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

  function scoreRows() {
    return G.players.map(function (p) { return { id: p.id, name: p.name, pts: G.scores[p.id] || 0 }; });
  }

  function publicState() {
    var s = {
      phase: G.phase,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color }; }),
      host: G.host || null,
      scores: scoreRows()
    };
    if (G.phase === 'turn' && G.current) {
      s.turnIndex = G.turnIndex;
      s.totalTurns = G.totalTurns;
      s.clockId = G.current.playerId;
      s.clockName = nameOf(G.current.playerId);
      s.turnScore = G.current.score;
      s.lockAt = G.current.lockAt;
      s.startedAt = G.current.startedAt;
    } else if (G.phase === 'turnEnd' && G.lastTurn) {
      s.turnIndex = G.turnIndex;
      s.totalTurns = G.totalTurns;
      s.lastClockId = G.lastTurn.playerId;
      s.lastClockName = nameOf(G.lastTurn.playerId);
      s.lastScore = G.lastTurn.score;
    } else if (G.phase === 'final') {
      s.rating = MLT.Hanabi.ratingFor(scoreRows().reduce(function (best, r) { return Math.max(best, r.pts); }, 0));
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
    G.players.push({ id: q.id, name: q.name, emoji: q.emoji || '', color: q.color || '' });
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
  /* item pool                                                           */
  /* ------------------------------------------------------------------ */
  var ALL_ITEMS = MLT.Hanabi.allItems();
  function drawItem() {
    var remaining = ALL_ITEMS.filter(function (it) { return G.usedItems.indexOf(it) < 0; });
    if (!remaining.length) {
      /* exhausted the whole pool in one very long session — allow repeats,
         just never the item that's currently in play */
      remaining = ALL_ITEMS.filter(function (it) { return !G.current || it !== G.current.item; });
      G.usedItems = [];
    }
    var pick = remaining[Math.floor(Math.random() * remaining.length)];
    G.usedItems.push(pick);
    return pick;
  }

  function sendItemToOthers() {
    if (!bus || !G.current) return;
    G.players.forEach(function (p) {
      if (p.id === G.current.playerId) return;
      bus.send({ t: 'item', to: p.id, item: G.current.item, startedAt: G.current.startedAt });
    });
  }

  /* ------------------------------------------------------------------ */
  /* game flow                                                           */
  /* ------------------------------------------------------------------ */
  function startGame() {
    MLT.Ambient.stop();
    G.turnsPerPlayer = parseInt($('#turns').value, 10) || 2;
    G.secs = parseInt($('#secs').value, 10) || 60;
    G.order = MLT.Hanabi.shuffle(G.players.map(function (p) { return p.id; }));
    G.turnIndex = -1;
    G.totalTurns = G.order.length * G.turnsPerPlayer;
    G.usedItems = [];
    G.scores = {};
    G.players.forEach(function (p) { G.scores[p.id] = 0; });
    save();
    A.ready();
    A.sfx('start');
    A.music('round');
    nextTurn();
  }

  function nextTurn(skipGuard) {
    skipGuard = skipGuard || 0;
    G.turnIndex++;
    if (G.turnIndex >= G.totalTurns || G.players.length < 2) { finishGame(); return; }
    var candidateId = G.order[G.turnIndex % G.order.length];
    if (!playerById(candidateId)) {
      if (skipGuard > G.totalTurns + 5) { finishGame(); return; } /* safety valve */
      nextTurn(skipGuard + 1);
      return;
    }
    var item = drawItem();
    G.current = { playerId: candidateId, item: item, score: 0, startedAt: Date.now(), lockAt: Date.now() + G.secs * 1000 };
    G.phase = 'turn';
    save();
    show('turn');
    renderTurn();
    broadcast(true);
    sendItemToOthers();
    runClock();
    A.sfx('start');
  }

  function registerGuess(correct) {
    if (G.phase !== 'turn' || !G.current) return;
    if (correct) G.current.score++;
    G.current.item = drawItem();
    save();
    renderTurn();
    broadcast(true);
    sendItemToOthers();
    A.sfx(correct ? 'winner' : 'blip');
  }

  function endTurn() {
    if (G.phase !== 'turn' || !G.current) return;
    clearInterval(clockTimer);
    var playerId = G.current.playerId, score = G.current.score;
    G.scores[playerId] = (G.scores[playerId] || 0) + score;
    G.lastTurn = { playerId: playerId, score: score };
    G.current = null;
    G.phase = 'turnEnd';
    save();
    show('turn');
    renderTurn();
    broadcast(true);
    A.sfx(score >= 5 ? 'winner' : 'reveal');
  }

  function finishGame() {
    clearInterval(clockTimer);
    G.phase = 'final';
    G.current = null;
    save();
    show('final');
    renderFinal();
    broadcast(true);
    A.sfx('gameover');
    A.music('victory');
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
        if (G.phase === 'turn' && G.current && m.from !== G.current.playerId) {
          if (bus) bus.send({ t: 'item', to: m.from, item: G.current.item, startedAt: G.current.startedAt });
        }
        return;
      }
      if (G.players.length >= 10) {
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
      G.players.push({ id: m.from, name: String(m.name).slice(0, 18), emoji: m.emoji || '', color: m.color || '' });
      A.sfx('join');
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        var wasClock = G.phase === 'turn' && G.current && m.from === G.current.playerId;
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (wasClock) {
          if (G.players.length < 2) { finishGame(); return; }
          endTurn();
          nextTurn();
        } else {
          renderAll(); broadcast(true);
        }
      } else {
        var pi = indexOfPending(m.from);
        if (pi >= 0) { G.pending.splice(pi, 1); save(); renderLobby(); }
      }

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      if (m.do === 'start' && G.phase === 'lobby' && G.players.length >= 2) startGame();
      else if (m.do === 'next' && G.phase === 'turnEnd') nextTurn();

    } else if (m.t === 'got') {
      if (G.phase !== 'turn' || !G.current) return;
      if (m.from !== G.current.playerId) return;
      registerGuess(true);

    } else if (m.t === 'pass') {
      if (G.phase !== 'turn' || !G.current) return;
      if (m.from !== G.current.playerId) return;
      registerGuess(false);
    }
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
    MLT.Ambient.start('hanabi');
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
    $('#btnStart').disabled = G.players.length < 2;
    $('#lobbyHint').textContent = G.players.length < 2
      ? 'Waiting for people to join… you need at least 2.'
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
      ? nameOf(G.host) + "'s phone can now drive the lobby — you can walk away from this screen."
      : 'Tap a name to hand lobby control to that phone.';
  }

  function renderScoreboard(node) {
    node.innerHTML = '';
    scoreRows().sort(function (a, b) { return b.pts - a.pts; }).forEach(function (r) {
      node.appendChild(el('div', { class: 'chip' + (G.current && r.id === G.current.playerId ? ' remote' : '') }, [
        avatar(r.name, indexOfPlayer(r.id), null, playerById(r.id)),
        el('span', { text: r.name + ' · ' + r.pts })
      ]));
    });
  }

  function renderTurn() {
    if (G.phase === 'turn' && G.current) {
      $('#turnProgress').textContent = 'Turn ' + (G.turnIndex + 1) + ' / ' + G.totalTurns;
      $('#clockName').textContent = nameOf(G.current.playerId);
      $('#turnScore').textContent = G.current.score;
      $('#turnEndBox').classList.add('hidden');
      $('#turnLiveBox').classList.remove('hidden');
    } else if (G.phase === 'turnEnd' && G.lastTurn) {
      $('#turnProgress').textContent = 'Turn ' + (G.turnIndex + 1) + ' / ' + G.totalTurns;
      $('#turnLiveBox').classList.add('hidden');
      $('#turnEndBox').classList.remove('hidden');
      $('#turnEndName').textContent = nameOf(G.lastTurn.playerId);
      $('#turnEndScore').textContent = G.lastTurn.score;
      $('#btnNextTurn').disabled = false;
    }
    renderScoreboard($('#scoreboard'));
  }

  var clockTimer = null;
  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#clock');
    function tick() {
      if (!G.current || !G.current.lockAt) { clock.textContent = ''; return; }
      var left = Math.max(0, G.current.lockAt - Date.now());
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 10000);
      if (left <= 0) { endTurn(); return; }
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var sorted = scoreRows().sort(function (a, b) { return b.pts - a.pts; });
    var top = sorted.length ? sorted[0].pts : 0;
    var rating = MLT.Hanabi.ratingFor(top);
    $('#finalTitle').textContent = rating.label;
    $('#finalSub').textContent = rating.blurb;

    MLT.renderPodium($('#podium'), sorted, {
      score: function (p) { return p.pts + (p.pts === 1 ? ' item' : ' items'); },
      colorIdx: function (p) { return indexOfPlayer(p.id); },
      onWinnerRevealed: function () {
        MLT.Celebrate.hanabi();
      }
    });

    var lb = $('#lb');
    lb.innerHTML = '';
    sorted.slice(3).forEach(function (p, i) {
      lb.appendChild(el('div', { class: 'lbrow' }, [
        el('div', { class: 'rank', text: String(i + 4) }),
        el('div', { class: 'name' }, [avatar(p.name, indexOfPlayer(p.id)), el('span', { text: p.name })]),
        el('div', { class: 'pts', text: p.pts + (p.pts === 1 ? ' item' : ' items') })
      ]));
    });
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'turn' || G.phase === 'turnEnd') renderTurn();
    else renderFinal();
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
    MLT.toast('Tester mode isn\u2019t wired up for Hanabi Night yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'hanabi', bus: bus, G: G }, startGame); });
  $('#btnNextTurn').addEventListener('click', function () { if (G.phase === 'turnEnd') nextTurn(); });
  $('#btnAgain').addEventListener('click', function () {
    G.phase = 'lobby';
    G.order = []; G.turnIndex = -1; G.totalTurns = 0; G.usedItems = []; G.current = null; G.lastTurn = null; G.scores = {};
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  });
  $('#btnHome').addEventListener('click', newRoom);

  $('#turns').value = String(G.turnsPerPlayer);
  $('#secs').value = String(G.secs);

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && (saved.phase === 'turn' || saved.phase === 'turnEnd')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
