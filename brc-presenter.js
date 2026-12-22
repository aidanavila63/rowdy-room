(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'brc.host.v1';
  var STRIKE_PENALTY_MS = 15000;

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      mapId: 'vault', puzzleCount: 6, secondsPerPuzzle: 50, puzzleIndex: 0,
      players: [], roleCounts: {},
      current: null, strikes: 0, endsAt: null, missionTotalMs: 0,
      recap: [], result: null,
      host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.roleCounts) G.roleCounts = {};
  if (!G.recap) G.recap = [];
  if (G.strikes === undefined) G.strikes = 0;
  if (!G.mapId) G.mapId = 'vault';
  if (!G.puzzleCount) G.puzzleCount = 6;
  if (!G.secondsPerPuzzle) G.secondsPerPuzzle = 50;
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.lastSeenAt) G.lastSeenAt = {};
  if (G.vis !== 'public' && G.vis !== 'private') G.vis = 'public';
  if (!G.pending) G.pending = [];
  save();

  var typeBag = MLT.Breach.makeTypeBag();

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
    MLT.announceRoom(dir, { code: G.code, slug: 'breach', vis: G.vis, n: G.players.length });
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
    G.puzzleIndex = 0;
    G.players = [];
    G.pending = [];
    G.roleCounts = {};
    G.current = null;
    G.strikes = 0;
    G.endsAt = null;
    G.recap = [];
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
    show(G.phase === 'mission' ? 'mission' : G.phase === 'final' ? 'final' : 'lobby');
    renderAll();
    makeQR();
    if (G.phase === 'mission') runClock();
    broadcast(true);
    A.ready();
    A.music(G.phase === 'mission' ? 'round' : 'lobby');
  }

  function openStart() {
    show('start');
    var resumable = !!(saved && saved.code && (saved.players.length || saved.phase !== 'lobby'));
    $('#btnResume').classList.toggle('hidden', !resumable);
    if (resumable) {
      var n = saved.players.length;
      $('#btnResume').textContent = 'Resume room ' + saved.code + ' · ' + n + ' player' + (n === 1 ? '' : 's');
      $('#startHint').textContent = 'Creating a new room clears the players and the mission. Nothing carries over either way.';
    } else {
      $('#startHint').textContent = '';
    }
  }

  var broadcast = MLT.createBroadcaster({
    debounceMs: 900,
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
      host: G.host || null
    };
    if (G.phase === 'mission' && G.current) {
      s.mapId = G.mapId;
      s.puzzleIndex = G.puzzleIndex;
      s.puzzleCount = G.puzzleCount;
      s.strikes = G.strikes;
      s.endsAt = G.endsAt;
      s.type = G.current.type;
      s.clueId = G.current.clueId;
      s.actionId = G.current.actionId;
      s.startedAt = G.current.startedAt;
    } else if (G.phase === 'final') {
      s.result = G.result;
      s.recap = G.recap;
      s.strikes = G.strikes;
      s.puzzleCount = G.puzzleCount;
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
  /* role rotation — whoever has done the fewest puzzles (either role)    */
  /* goes next, so a long mission cycles everyone through both jobs       */
  /* roughly evenly rather than the same two people always paired up.     */
  /* ------------------------------------------------------------------ */
  function roleScore(id) {
    var c = G.roleCounts[id] || { clue: 0, action: 0 };
    return c.clue + c.action;
  }
  function pickRoles() {
    var pool = G.players.slice().sort(function (a, b) {
      return (roleScore(a.id) - roleScore(b.id)) || (Math.random() - 0.5);
    });
    var a = pool[0], b = pool[1];
    var aIsClue = Math.random() < 0.5;
    return aIsClue ? { clueId: a.id, actionId: b.id } : { clueId: b.id, actionId: a.id };
  }

  function sendPuzzleData() {
    if (!bus || !G.current) return;
    bus.send({ t: 'role', to: G.current.clueId, role: 'clue', puzzleType: G.current.type, startedAt: G.current.startedAt, data: G.current.clue });
    bus.send({ t: 'role', to: G.current.actionId, role: 'action', puzzleType: G.current.type, startedAt: G.current.startedAt, data: G.current.action });
  }

  function buildPuzzle(type) {
    return MLT.Breach.makePuzzle(type, G.puzzleIndex);
  }

  function startMission() {
    MLT.Ambient.stop();
    var map = MLT.Breach.mapById($('#mapSelect').value);
    G.phase = 'mission';
    G.mapId = map.id;
    G.puzzleCount = map.puzzleCount;
    G.secondsPerPuzzle = map.secondsPerPuzzle;
    G.puzzleIndex = -1;
    G.strikes = 0;
    G.recap = [];
    G.result = null;
    G.roleCounts = {};
    G.players.forEach(function (p) { G.roleCounts[p.id] = { clue: 0, action: 0 }; });
    G.missionTotalMs = G.puzzleCount * G.secondsPerPuzzle * 1000;
    G.endsAt = Date.now() + G.missionTotalMs;
    typeBag = MLT.Breach.makeTypeBag();
    save();
    show('mission');
    broadcast(true);
    runClock();
    A.ready();
    A.sfx('start');
    A.music('round');
    nextPuzzle();
  }

  /* Advances to the next puzzle, or finishes the mission if that was the
     last one. Also used (with the index untouched) to serve up a fresh
     instance of the SAME puzzle after a wrong answer. */
  function nextPuzzle(keepIndex) {
    if (!keepIndex) G.puzzleIndex++;
    if (G.puzzleIndex >= G.puzzleCount) { finishMission('success'); return; }
    if (G.players.length < 2) { finishMission('abandoned'); return; }
    var roles = !keepIndex || !G.current ? pickRoles() : { clueId: G.current.clueId, actionId: G.current.actionId };
    /* a departed role-holder forces a fresh pick even mid-retry */
    if (!playerById(roles.clueId) || !playerById(roles.actionId)) roles = pickRoles();
    G.roleCounts[roles.clueId] = G.roleCounts[roles.clueId] || { clue: 0, action: 0 };
    G.roleCounts[roles.actionId] = G.roleCounts[roles.actionId] || { clue: 0, action: 0 };
    if (!keepIndex) {
      G.roleCounts[roles.clueId].clue++;
      G.roleCounts[roles.actionId].action++;
    }
    var type = keepIndex && G.current ? G.current.type : typeBag.next();
    var built = buildPuzzle(type);
    G.current = {
      type: built.type, action: built.action, clue: built.clue, meta: built.meta,
      clueId: roles.clueId, actionId: roles.actionId, startedAt: Date.now()
    };
    save();
    renderMission();
    broadcast(true);
    sendPuzzleData();
  }

  function finishMission(result) {
    clearInterval(clockTimer);
    G.phase = 'final';
    G.result = result;
    G.current = null;
    save();
    show('final');
    renderFinal();
    broadcast(true);
    if (result === 'success') { A.sfx('gameover'); A.music('victory'); }
    else { A.sfx('bye'); A.music(null); }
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
        /* a reconnecting role-holder mid-mission needs their secret data
           re-sent — the public state never carries it. */
        if (G.phase === 'mission' && G.current && (m.from === G.current.clueId || m.from === G.current.actionId)) {
          sendPuzzleData();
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
      G.players.push({ id: m.from, name: String(m.name).slice(0, 18), pts: 0, emoji: m.emoji || '', color: m.color || '' });
      A.sfx('join');
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        var wasRoleHolder = G.phase === 'mission' && G.current &&
          (m.from === G.current.clueId || m.from === G.current.actionId);
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (G.phase === 'mission' && wasRoleHolder) {
          if (G.players.length < 2) { finishMission('abandoned'); return; }
          nextPuzzle(true); /* fresh instance, roles reassigned */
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
      if (m.do === 'start' && G.phase === 'lobby' && G.players.length >= 2) startGameFromSettings();

    } else if (m.t === 'answer') {
      if (G.phase !== 'mission' || !G.current) return;
      if (m.from !== G.current.actionId) return;
      if (m.startedAt !== G.current.startedAt) return;
      var correct = MLT.Breach.solve(G.current.type, G.current.meta, G.current.action, m.answer);
      if (correct) {
        var elapsed = Math.max(1, Math.round((Date.now() - G.current.startedAt) / 1000));
        G.recap.push({
          index: G.puzzleIndex, type: G.current.type,
          clueName: nameOf(G.current.clueId), actionName: nameOf(G.current.actionId),
          elapsed: elapsed
        });
        A.sfx('winner');
        if (bus) bus.send({ t: 'solved', to: G.current.clueId });
        if (bus) bus.send({ t: 'solved', to: G.current.actionId });
        save();
        nextPuzzle();
        return;
      }
      /* a 'check' is the dial puzzle's continuous auto-validate-as-you-turn
         probe — fiddling toward the answer never costs a strike, only a
         deliberate 'commit' (cutting a wire, submitting a keypad code) can. */
      if (m.kind === 'check') return;
      G.strikes++;
      G.endsAt = Math.max(Date.now() + 2000, (G.endsAt || Date.now()) - STRIKE_PENALTY_MS);
      A.sfx('buzz');
      if (G.strikes >= 3) { save(); finishMission('strikes'); return; }
      save();
      nextPuzzle(true);
      if (bus) {
        bus.send({ t: 'strike', to: G.current.clueId, strikes: G.strikes });
        bus.send({ t: 'strike', to: G.current.actionId, strikes: G.strikes });
      }
    }
  }

  function startGameFromSettings() { startMission(); }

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
        new QRCode(box, { text: joinUrl(), width: 164, height: 164, colorDark: '#05040e', colorLight: '#ffffff' });
      }
    } catch (e) {}
  }

  function renderLobby() {
    MLT.Ambient.start('breach');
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
      ? nameOf(G.host) + "'s phone can now start the mission — you can walk away from this screen."
      : 'Tap a name to hand the start button to that phone.';
  }

  var PUZZLE_NAMES = { wires: '🧵 Wire Cutters', dials: '🎛️ Symbol Dial', keypad: '🔢 Keypad Riddle' };
  var PUZZLE_FLAVOR = {
    wires: 'One of them has the rulebook. The other has the wires in front of them. Describe the wires out loud and work out which one to cut.',
    dials: 'One of them knows the target pattern. The other has the dials and no idea what it looks like — talk them into it.',
    keypad: "One of them has the code. The other's typing it in blind, one digit at a time, as fast as it's read out."
  };

  function renderMission() {
    if (!G.current) return;
    var map = MLT.Breach.mapById(G.mapId);
    $('#missionProgress').textContent = map.name + ' · Puzzle ' + (G.puzzleIndex + 1) + ' / ' + G.puzzleCount;
    $('#puzzleName').textContent = PUZZLE_NAMES[G.current.type] || G.current.type;
    $('#puzzleFlavor').textContent = PUZZLE_FLAVOR[G.current.type] || '';
    $('#clueName').textContent = nameOf(G.current.clueId);
    $('#actionName').textContent = nameOf(G.current.actionId);
    renderStrikes();
  }

  function renderStrikes() {
    var box = $('#strikesDisplay');
    box.innerHTML = '';
    for (var i = 0; i < 3; i++) box.appendChild(el('i', { class: i < G.strikes ? 'lit' : '', text: '⬤' }));
  }

  var clockTimer = null;
  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#clock');
    function tick() {
      if (!G.endsAt) { clock.textContent = '--:--'; return; }
      var left = Math.max(0, G.endsAt - Date.now());
      var m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
      clock.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
      clock.classList.toggle('urgent', left <= 30000);
      if (left <= 0 && G.phase === 'mission') { finishMission('time'); return; }
    }
    tick();
    clockTimer = setInterval(tick, 500);
  }

  var RESULT_COPY = {
    success: { kicker: 'Mission report', title: 'You escaped!', sub: 'Every puzzle cracked before the clock ran out — nicely talked through.' },
    strikes: { kicker: 'Mission report', title: 'Compromised', sub: 'Three wrong moves and the vault locked everyone out for good.' },
    time: { kicker: 'Mission report', title: "Time's up", sub: "The clock beat you to it — so close doesn't count in a vault." },
    abandoned: { kicker: 'Mission report', title: 'Mission abandoned', sub: 'Not enough people left in the room to keep going.' }
  };

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var copy = RESULT_COPY[G.result] || RESULT_COPY.time;
    var map = MLT.Breach.mapById(G.mapId);
    $('#finalKicker').textContent = copy.kicker + ' · ' + map.name;
    $('#finalTitle').textContent = copy.title;
    $('#finalSub').textContent = copy.sub + ' Solved ' + G.recap.length + ' / ' + G.puzzleCount + ' puzzles · ' + G.strikes + ' strike' + (G.strikes === 1 ? '' : 's') + '.';
    if (G.result === 'success') MLT.confetti(['#22e6ff', '#ffd23f', '#b6ff3b']);
    MLT.Celebrate.breach(G.result === 'success');

    var box = $('#recap');
    box.innerHTML = '';
    if (!G.recap.length) {
      box.appendChild(el('p', { class: 'tiny', text: "Didn't crack the first one — happens to the best heist crews." }));
    }
    G.recap.forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: 'Puzzle ' + (r.index + 1) + ' · ' + (PUZZLE_NAMES[r.type] || r.type) }),
        el('span', { class: 'tiny', text: r.clueName + ' & ' + r.actionName + ' · ' + r.elapsed + 's' })
      ]));
    });
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'mission') renderMission();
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
    MLT.toast('Tester mode isn\u2019t wired up for Breach yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#mapSelect').addEventListener('change', function () {
    $('#mapBlurb').textContent = MLT.Breach.mapById($('#mapSelect').value).blurb;
  });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'breach', bus: bus, G: G }, startGameFromSettings); });
  $('#btnAgain').addEventListener('click', function () {
    G.phase = 'lobby';
    G.puzzleIndex = 0; G.current = null; G.strikes = 0; G.recap = []; G.result = null; G.endsAt = null;
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  });
  $('#btnHome').addEventListener('click', newRoom);

  $('#mapSelect').value = G.mapId;
  $('#mapBlurb').textContent = MLT.Breach.mapById(G.mapId).blurb;

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && saved.phase === 'mission') enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
