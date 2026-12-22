(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'bal.host.v1';
  var B = MLT.Balance;
  var TEAM_MIN = 2, TEAM_MAX = 5;

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankTeamState() { return { ball: { pos: 50, vel: 0 }, zone: null, banked: 0, drops: 0, recap: [] }; }

  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      target: 5, players: [], teams: { A: [], B: [] }, tilts: {},
      state: { A: blankTeamState(), B: blankTeamState() },
      winner: null,
      host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.tilts) G.tilts = {};
  if (!G.teams) G.teams = { A: [], B: [] };
  if (!G.state) G.state = { A: blankTeamState(), B: blankTeamState() };
  if (!G.state.A) G.state.A = blankTeamState();
  if (!G.state.B) G.state.B = blankTeamState();
  if (G.winner === undefined) G.winner = null;
  if (!G.target) G.target = 5;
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
    MLT.announceRoom(dir, { code: G.code, slug: 'balance', vis: G.vis, n: G.players.length });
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
    clearInterval(physicsTimer);
    G.code = (typeof forceCode === 'string' && /^[A-Z0-9]{4}$/.test(forceCode)) ? forceCode : randomCode();
    G.vis = (vis === 'public' || vis === 'private') ? vis : (G.vis || 'public');
    G.seq = 0;
    G.phase = 'lobby';
    G.players = [];
    G.pending = [];
    G.teams = { A: [], B: [] };
    G.tilts = {};
    G.state = { A: blankTeamState(), B: blankTeamState() };
    G.winner = null;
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
    clearInterval(physicsTimer);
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
    show(G.phase === 'playing' ? 'table' : G.phase === 'final' ? 'final' : 'lobby');
    renderAll();
    makeQR();
    if (G.phase === 'playing') startPhysics();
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
    debounceMs: 150,
    publish: function () {
      if (!bus) return;
      G.seq++;
      G.lastActivity = Date.now();
      save();
      bus.sendState({ t: 'state', seq: G.seq, now: Date.now(), s: publicState() });
      announceNow();
    }
  });

  function teamOf(id) {
    if (G.teams.A.indexOf(id) >= 0) return 'A';
    if (G.teams.B.indexOf(id) >= 0) return 'B';
    return null;
  }

  function publicTeamState(key) {
    var st = G.state[key];
    return { ball: st.ball, zone: st.zone, banked: st.banked, drops: st.drops, target: G.target };
  }

  function publicState() {
    var s = {
      phase: G.phase,
      players: G.players.map(function (p) { return { id: p.id, name: p.name, emoji: p.emoji, color: p.color, team: teamOf(p.id) }; }),
      host: G.host || null,
      target: G.target
    };
    if (G.phase === 'playing' || G.phase === 'final') {
      s.A = publicTeamState('A');
      s.B = publicTeamState('B');
    }
    if (G.phase === 'final') {
      s.winner = G.winner;
      s.ratingA = B.dropsRating(G.state.A.drops);
      s.ratingB = B.dropsRating(G.state.B.drops);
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
    G.tilts[q.id] = 0;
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
  /* team assignment — tap a chip to cycle Unassigned -> Team A -> Team B */
  /* ------------------------------------------------------------------ */
  function removeFromTeams(id) {
    G.teams.A = G.teams.A.filter(function (x) { return x !== id; });
    G.teams.B = G.teams.B.filter(function (x) { return x !== id; });
  }
  function cycleTeam(id) {
    var cur = teamOf(id);
    removeFromTeams(id);
    if (cur === null) G.teams.A.push(id);
    else if (cur === 'A') G.teams.B.push(id);
    /* cur === 'B' falls through to unassigned */
    save(); renderLobby(); broadcast(true);
  }
  function autoSplit() {
    var ids = shuffleIds(G.players.map(function (p) { return p.id; }));
    var capped = ids.slice(0, TEAM_MAX * 2);
    var half = Math.ceil(capped.length / 2);
    G.teams.A = capped.slice(0, half);
    G.teams.B = capped.slice(half);
    save(); renderLobby(); broadcast(true);
  }
  function shuffleIds(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function teamsReady() {
    return G.teams.A.length >= TEAM_MIN && G.teams.A.length <= TEAM_MAX &&
           G.teams.B.length >= TEAM_MIN && G.teams.B.length <= TEAM_MAX;
  }

  /* ------------------------------------------------------------------ */
  function startGame() {
    MLT.Ambient.stop();
    if (!teamsReady()) return;
    G.target = parseInt($('#targetCount').value, 10) || 5;
    G.players.forEach(function (p) { G.tilts[p.id] = 0; });
    G.state = {
      A: { ball: { pos: 50, vel: 0 }, zone: B.makeZone(Date.now(), 50), banked: 0, drops: 0, recap: [] },
      B: { ball: { pos: 50, vel: 0 }, zone: B.makeZone(Date.now(), 50), banked: 0, drops: 0, recap: [] }
    };
    G.winner = null;
    G.phase = 'playing';
    save();
    show('table');
    renderTable();
    broadcast(true);
    A.ready();
    A.sfx('start');
    A.music('round');
    startPhysics();
  }

  var physicsTimer = null;
  function startPhysics() {
    clearInterval(physicsTimer);
    physicsTimer = setInterval(physicsTick, B.TICK_MS);
  }
  function tiltsForTeam(key) {
    var out = {};
    G.teams[key].forEach(function (id) { if (playerById(id)) out[id] = G.tilts[id] || 0; });
    return out;
  }
  function physicsTick() {
    if (G.phase !== 'playing') { clearInterval(physicsTimer); return; }
    var finished = null;
    ['A', 'B'].forEach(function (key) {
      if (finished) return;
      var st = G.state[key];
      var tilt = B.avgTilt(tiltsForTeam(key));
      var r = B.tick(st.ball, st.zone, tilt, Date.now());
      st.ball = r.ball;
      st.zone = r.zone;
      if (r.dropped) {
        st.drops++;
        st.recap.push({ kind: 'drop', n: st.drops });
        A.sfx('buzz');
        MLT.screenShake();
      } else if (r.banked) {
        st.banked++;
        st.recap.push({ kind: 'bank', n: st.banked });
        A.sfx('winner');
        if (st.banked >= G.target) finished = key;
      }
    });
    save();
    renderTable();
    broadcast(false);
    if (finished) finishGame(finished);
  }

  function finishGame(winner) {
    clearInterval(physicsTimer);
    G.phase = 'final';
    G.winner = winner;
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
      G.players.push({ id: m.from, name: String(m.name).slice(0, 18), emoji: m.emoji || '', color: m.color || '' });
      G.tilts[m.from] = 0;
      A.sfx('join');
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        G.players.splice(i, 1);
        delete G.tilts[m.from];
        removeFromTeams(m.from);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save(); renderAll(); broadcast(true);
      } else {
        var pi = indexOfPending(m.from);
        if (pi >= 0) { G.pending.splice(pi, 1); save(); renderLobby(); }
      }

    } else if (m.t === 'cmd') {
      if (!G.host || m.from !== G.host) return;
      if (!(m.n > G.lastCmd)) return;
      G.lastCmd = m.n;
      save();
      if (m.do === 'start' && G.phase === 'lobby' && teamsReady()) startGame();
      else if (m.do === 'again' && G.phase === 'final') resetToLobby();

    } else if (m.t === 'tilt') {
      if (G.phase !== 'playing' || !playerById(m.from)) return;
      if (typeof m.value !== 'number' || isNaN(m.value)) return;
      G.tilts[m.from] = Math.max(-1, Math.min(1, m.value));
    }
  }

  function resetToLobby() {
    clearInterval(physicsTimer);
    G.phase = 'lobby';
    G.tilts = {};
    G.state = { A: blankTeamState(), B: blankTeamState() };
    G.winner = null;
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
    MLT.Ambient.start('balance');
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

    $('#pcount').textContent = '(' + G.players.length + ')';

    function teamChip(p, i) {
      var tm = teamOf(p.id);
      return el('button', {
        class: 'ghost mini team-chip' + (tm ? ' team-' + tm : ''),
        onclick: function () { cycleTeam(p.id); }
      }, [avatar(p.name, i, null, p), el('span', { text: p.name + (tm ? ' · Team ' + tm : ' · tap to assign') })]);
    }

    var unassigned = G.players.filter(function (p) { return !teamOf(p.id); });
    var uBox = $('#unassignedPlayers');
    uBox.innerHTML = '';
    unassigned.forEach(function (p) { uBox.appendChild(teamChip(p, indexOfPlayer(p.id))); });

    var aBox = $('#teamAPlayers');
    aBox.innerHTML = '';
    G.teams.A.forEach(function (id) { var p = playerById(id); if (p) aBox.appendChild(teamChip(p, indexOfPlayer(p.id))); });
    $('#teamACount').textContent = '(' + G.teams.A.length + ' / ' + TEAM_MAX + ')';

    var bBox = $('#teamBPlayers');
    bBox.innerHTML = '';
    G.teams.B.forEach(function (id) { var p = playerById(id); if (p) bBox.appendChild(teamChip(p, indexOfPlayer(p.id))); });
    $('#teamBCount').textContent = '(' + G.teams.B.length + ' / ' + TEAM_MAX + ')';

    renderHostPick();
    $('#btnStart').disabled = !teamsReady();
    if (G.players.length === 0) {
      $('#lobbyHint').textContent = 'Waiting for people to join…';
    } else if (!teamsReady()) {
      $('#lobbyHint').textContent = 'Tap a player to sort them onto Team A or Team B — each team needs ' + TEAM_MIN + '–' + TEAM_MAX + ' players.';
    } else {
      $('#lobbyHint').textContent = 'Both teams are set. Hit start.';
    }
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
      ? nameOf(G.host) + "'s phone can now start the show — you can walk away from this screen."
      : 'Tap a name to hand the start button to that phone.';
  }

  function renderTeamPanel(key) {
    var st = G.state[key];
    $('#banked' + key).textContent = st.banked + ' / ' + G.target;
    $('#ballDot' + key).style.left = st.ball.pos + '%';
    if (st.zone) {
      $('#zoneMark' + key).style.left = (st.zone.center - st.zone.radius) + '%';
      $('#zoneMark' + key).style.width = (st.zone.radius * 2) + '%';
      $('#zoneMark' + key).classList.toggle('holding', st.zone.holdStart !== null);
    }
    var box = $('#teamPlayers' + key);
    box.innerHTML = '';
    G.teams[key].forEach(function (id) {
      var p = playerById(id);
      if (!p) return;
      var t = G.tilts[id] || 0;
      var dir = t > 0.15 ? '➡' : (t < -0.15 ? '⬅' : '•');
      box.appendChild(el('span', { class: 'chip' }, [avatar(p.name, indexOfPlayer(id), null, p), el('span', { text: p.name + ' ' + dir })]));
    });
  }

  function renderTable() {
    renderTeamPanel('A');
    renderTeamPanel('B');
    $('#teamALead').classList.toggle('leading', G.state.A.banked > G.state.B.banked);
    $('#teamBLead').classList.toggle('leading', G.state.B.banked > G.state.A.banked);
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var winnerKey = G.winner;
    var loserKey = winnerKey === 'A' ? 'B' : 'A';
    $('#finalTitle').textContent = 'Team ' + winnerKey + ' wins!';
    $('#finalSub').textContent = 'Team ' + winnerKey + ' banked ' + G.state[winnerKey].banked + ' / ' + G.target +
      ' first (' + G.state[winnerKey].drops + ' drop' + (G.state[winnerKey].drops === 1 ? '' : 's') + '). ' +
      'Team ' + loserKey + ' had banked ' + G.state[loserKey].banked + ' when it ended.';
    MLT.Celebrate.balance(winnerKey === 'A' ? 'l' : 'r');

    var box = $('#finalTeams');
    box.innerHTML = '';
    ['A', 'B'].forEach(function (key) {
      var names = G.teams[key].map(function (id) { return nameOf(id); }).join(', ');
      box.appendChild(el('div', { class: 'qitem' + (key === winnerKey ? ' qitem-win' : '') }, [
        el('span', { text: 'Team ' + key + (key === winnerKey ? ' 🏆' : '') + ' — ' + names }),
        el('span', { class: 'tiny', text: G.state[key].banked + ' banked · ' + G.state[key].drops + ' drops' })
      ]));
    });
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'playing') renderTable();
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
    MLT.toast('Tester mode isn\u2019t wired up for Tower of Balance yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#btnAutoSplit').addEventListener('click', autoSplit);
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'balance', bus: bus, G: G }, startGame); });
  $('#btnAgain').addEventListener('click', resetToLobby);
  $('#btnHome').addEventListener('click', newRoom);

  $('#targetCount').value = String(G.target);

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && saved.phase === 'playing') enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
