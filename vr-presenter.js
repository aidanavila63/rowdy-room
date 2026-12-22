(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'vr.host.v1';

  /* Each All In bumps the room into a harder tier: more puzzles, less time
     per puzzle, a steeper strike penalty, and — from tier 2 on — periodic
     "hold your breath" guard events that freeze both roles for 5s while the
     clock keeps running. Round 1 is always the baseline tier (allIns=0). */
  var TIERS = [
    { label: 'Opening the vault', puzzleCount: 4, secondsPerPuzzle: 55, strikePenaltyMs: 15000, guardEvents: false },
    { label: 'Vigilant guards', puzzleCount: 5, secondsPerPuzzle: 48, strikePenaltyMs: 28000, guardEvents: false },
    { label: 'Guard patrol', puzzleCount: 6, secondsPerPuzzle: 44, strikePenaltyMs: 32000, guardEvents: true },
    { label: 'Lockdown protocol', puzzleCount: 7, secondsPerPuzzle: 40, strikePenaltyMs: 38000, guardEvents: true }
  ];
  function tierFor(allIns) {
    var t = TIERS[Math.min(allIns, TIERS.length - 1)];
    if (allIns >= TIERS.length) t = { label: t.label, puzzleCount: t.puzzleCount + (allIns - TIERS.length + 1), secondsPerPuzzle: t.secondsPerPuzzle, strikePenaltyMs: t.strikePenaltyMs, guardEvents: t.guardEvents };
    return t;
  }
  function roundScore(cleared, strikesUsed, elapsedSeconds) {
    return Math.max(50, cleared * 150 - strikesUsed * 60 - Math.round(elapsedSeconds * 1.5));
  }

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      crewName: '', round: 0, allIns: 0, runningScore: 0, bankedTotal: 0,
      puzzleCount: 0, puzzleIndex: 0, roundStartedAt: null,
      players: [], roleCounts: {},
      current: null, strikes: 0, endsAt: null, roundTotalMs: 0,
      guardUntil: null, nextGuardAt: null,
      mapHistory: [], currentMapId: null,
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
  if (G.allIns === undefined) G.allIns = 0;
  if (G.runningScore === undefined) G.runningScore = 0;
  if (G.bankedTotal === undefined) G.bankedTotal = 0;
  if (!G.crewName) G.crewName = '';
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.lastSeenAt) G.lastSeenAt = {};
  if (G.vis !== 'public' && G.vis !== 'private') G.vis = 'public';
  if (!G.pending) G.pending = [];
  if (!G.mapHistory) G.mapHistory = [];
  if (G.currentMapId === undefined) G.currentMapId = null;
  save();

  var obstacleBag = null;
  function tierNumFor(allIns) { return Math.min(allIns + 1, TIERS.length); }
  function currentMapDef() { return MLT.VaultMaps.byId(G.currentMapId); }
  function drawMap() {
    var r = MLT.VaultMaps.drawMap(G.mapHistory, G.currentMapId);
    G.currentMapId = r.id;
    G.mapHistory = r.history;
  }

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
    MLT.announceRoom(dir, { code: G.code, slug: 'vault-run', vis: G.vis, n: G.players.length });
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
    G.round = 0;
    G.allIns = 0;
    G.runningScore = 0;
    G.bankedTotal = 0;
    G.puzzleIndex = 0;
    G.players = [];
    G.pending = [];
    G.roleCounts = {};
    G.current = null;
    G.strikes = 0;
    G.endsAt = null;
    G.guardUntil = null;
    G.nextGuardAt = null;
    G.mapHistory = [];
    G.currentMapId = null;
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
    show(G.phase === 'round' ? 'round' : (G.phase === 'choice' ? 'choice' : (G.phase === 'final' ? 'final' : 'lobby')));
    renderAll();
    makeQR();
    if (G.phase === 'round') runClock();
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
      $('#startHint').textContent = 'Creating a new room clears the players and the run. Nothing carries over either way.';
    } else {
      $('#startHint').textContent = '';
    }
  }

  var broadcast = MLT.createBroadcaster({
    debounceMs: 400,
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
      crewName: G.crewName, round: G.round, allIns: G.allIns, runningScore: G.runningScore
    };
    if (G.currentMapId && (G.phase === 'round' || G.phase === 'choice')) {
      var md = currentMapDef();
      s.mapId = md.id; s.mapName = md.name; s.mapEmoji = md.emoji;
    }
    if (G.phase === 'round' && G.current) {
      s.tierLabel = tierFor(G.allIns).label;
      s.puzzleIndex = G.puzzleIndex;
      s.puzzleCount = G.puzzleCount;
      s.strikes = G.strikes;
      s.endsAt = G.endsAt;
      s.type = G.current.type;
      s.obstacleName = G.current.obstacleName;
      s.clueId = G.current.clueId;
      s.actionId = G.current.actionId;
      s.startedAt = G.current.startedAt;
      s.guardUntil = G.guardUntil;
    } else if (G.phase === 'choice') {
      s.lastRoundScore = G.recap.length ? G.recap[G.recap.length - 1].pts : 0;
      s.nextTier = tierFor(G.allIns + 1);
    } else if (G.phase === 'final') {
      s.result = G.result;
      s.recap = G.recap;
      s.bankedTotal = G.bankedTotal;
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
  /* role rotation (same fewest-first logic as Breach)                    */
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

  function startGame() {
    MLT.Ambient.stop();
    G.crewName = ($('#crewName').value || '').trim().slice(0, 24);
    G.round = 0;
    G.allIns = 0;
    G.runningScore = 0;
    G.bankedTotal = 0;
    G.recap = [];
    G.result = null;
    drawMap();
    save();
    A.ready();
    A.sfx('start');
    startRound();
  }

  function startRound() {
    var tier = tierFor(G.allIns);
    var tierNum = tierNumFor(G.allIns);
    G.round++;
    G.phase = 'round';
    G.puzzleCount = tier.puzzleCount;
    G.puzzleIndex = -1;
    G.strikes = 0;
    G.roleCounts = {};
    G.players.forEach(function (p) { G.roleCounts[p.id] = { clue: 0, action: 0 }; });
    G.roundTotalMs = G.puzzleCount * tier.secondsPerPuzzle * 1000;
    G.endsAt = Date.now() + G.roundTotalMs;
    G.roundStartedAt = Date.now();
    G.guardUntil = null;
    G.nextGuardAt = tier.guardEvents ? Date.now() + 15000 + Math.random() * 10000 : null;
    obstacleBag = MLT.VaultMaps.makeObstacleBag(currentMapDef(), tierNum);
    save();
    show('round');
    broadcast(true);
    runClock();
    A.music('round');
    nextPuzzle();
  }

  function nextPuzzle(keepIndex) {
    if (!keepIndex) G.puzzleIndex++;
    if (G.puzzleIndex >= G.puzzleCount) { clearRound(); return; }
    if (G.players.length < 2) { finishRun('abandoned'); return; }
    var roles = !keepIndex || !G.current ? pickRoles() : { clueId: G.current.clueId, actionId: G.current.actionId };
    if (!playerById(roles.clueId) || !playerById(roles.actionId)) roles = pickRoles();
    G.roleCounts[roles.clueId] = G.roleCounts[roles.clueId] || { clue: 0, action: 0 };
    G.roleCounts[roles.actionId] = G.roleCounts[roles.actionId] || { clue: 0, action: 0 };
    if (!keepIndex) {
      G.roleCounts[roles.clueId].clue++;
      G.roleCounts[roles.actionId].action++;
    }
    var obstacle = keepIndex && G.current ? G.current.obstacle : obstacleBag.next();
    var size = MLT.VaultMaps.sizeFor(obstacle.type, tierNumFor(G.allIns));
    var built = MLT.Breach.makePuzzle(obstacle.type, G.puzzleIndex, size);
    G.current = {
      type: built.type, obstacle: obstacle, obstacleName: obstacle.name,
      action: built.action, clue: built.clue, meta: built.meta,
      clueId: roles.clueId, actionId: roles.actionId, startedAt: Date.now()
    };
    save();
    renderRound();
    broadcast(true);
    sendPuzzleData();
  }

  function clearRound() {
    clearInterval(clockTimer);
    var elapsed = Math.max(1, Math.round((Date.now() - G.roundStartedAt) / 1000));
    var pts = roundScore(G.puzzleCount, G.strikes, elapsed);
    G.runningScore += pts;
    var md = currentMapDef();
    G.recap.push({ round: G.round, cleared: G.puzzleCount, strikes: G.strikes, elapsed: elapsed, pts: pts, tier: tierFor(G.allIns).label, mapName: md.name, mapEmoji: md.emoji });
    G.current = null;
    G.phase = 'choice';
    save();
    show('choice');
    renderChoice();
    broadcast(true);
    A.sfx('winner');
    A.music(null);
  }

  function goAllIn() {
    if (G.phase !== 'choice') return;
    G.allIns++;
    drawMap();
    A.sfx('start');
    startRound();
  }

  function walkAway() {
    if (G.phase !== 'choice') return;
    G.bankedTotal = G.runningScore;
    finishRun('walked');
  }

  function finishRun(result) {
    clearInterval(clockTimer);
    G.phase = 'final';
    G.result = result;
    G.current = null;
    if (result !== 'walked') G.bankedTotal = 0;
    save();
    show('final');
    renderFinal();
    broadcast(true);
    if (result === 'walked') {
      A.sfx('gameover'); A.music('victory');
      if (G.bankedTotal > 0 && window.MLT.VaultLeaderboard) {
        window.MLT.VaultLeaderboard.submit(G.crewName || 'Unnamed Crew', G.bankedTotal, G.allIns);
      }
    } else {
      A.sfx('buzz'); A.music(null);
    }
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
        if (G.phase === 'round' && G.current && (m.from === G.current.clueId || m.from === G.current.actionId)) {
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
      G.players.push({ id: m.from, name: String(m.name).slice(0, 18), emoji: m.emoji || '', color: m.color || '' });
      A.sfx('join');
      save(); renderAll(); broadcast(true);

    } else if (m.t === 'bye') {
      var i = indexOfPlayer(m.from);
      if (i >= 0) {
        var wasRoleHolder = G.phase === 'round' && G.current &&
          (m.from === G.current.clueId || m.from === G.current.actionId);
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (G.phase === 'round' && wasRoleHolder) {
          if (G.players.length < 2) { finishRun('abandoned'); return; }
          nextPuzzle(true);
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
      else if (m.do === 'allin' && G.phase === 'choice') goAllIn();
      else if (m.do === 'walk' && G.phase === 'choice') walkAway();

    } else if (m.t === 'answer') {
      if (G.phase !== 'round' || !G.current) return;
      if (m.from !== G.current.actionId) return;
      if (m.startedAt !== G.current.startedAt) return;
      if (G.guardUntil && Date.now() < G.guardUntil) return; /* frozen — no submits during a guard event */
      var correct = MLT.Breach.solve(G.current.type, G.current.meta, G.current.action, m.answer);
      if (correct) {
        A.sfx('winner');
        if (bus) bus.send({ t: 'solved', to: G.current.clueId });
        if (bus) bus.send({ t: 'solved', to: G.current.actionId });
        save();
        nextPuzzle();
        return;
      }
      if (m.kind === 'check') return;
      G.strikes++;
      var penalty = tierFor(G.allIns).strikePenaltyMs;
      G.endsAt = Math.max(Date.now() + 2000, (G.endsAt || Date.now()) - penalty);
      A.sfx('buzz');
      if (G.strikes >= 3) { save(); finishRun('busted-strikes'); return; }
      save();
      nextPuzzle(true);
      if (bus) {
        bus.send({ t: 'strike', to: G.current.clueId, strikes: G.strikes });
        bus.send({ t: 'strike', to: G.current.actionId, strikes: G.strikes });
      }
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
    MLT.Ambient.start('vault-run');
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
      ? 'Waiting for the crew to join… you need at least 2.'
      : 'Crew\u2019s in. Hit start.';
    renderMapRoster();
    if (window.MLT.VaultLeaderboard) window.MLT.VaultLeaderboard.render($('#leaderboardBox'));
  }

  function renderMapRoster() {
    var box = $('#mapRoster');
    if (!box) return;
    box.innerHTML = '';
    MLT.VaultMaps.MAPS.forEach(function (m) {
      var hit = G.mapHistory.indexOf(m.id) >= 0;
      box.appendChild(el('span', { class: 'chip' + (hit ? ' dim' : ''), title: m.blurb }, [
        el('span', { text: m.emoji + ' ' + m.name })
      ]));
    });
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
      ? nameOf(G.host) + "'s phone can now drive the run — you can walk away from this screen."
      : 'Tap a name to hand the controls to that phone.';
  }

  var PUZZLE_NAMES = { wires: '🧵 Wire Cutters', dials: '🎛️ Symbol Dial', keypad: '🔢 Keypad Riddle', lasers: '📡 Laser Grid', plates: '🦶 Pressure Plates' };

  function renderRound() {
    if (!G.current) return;
    var tier = tierFor(G.allIns);
    var md = currentMapDef();
    $('#mapBadge').textContent = md.emoji + ' ' + md.name;
    $('#roundProgress').textContent = 'Round ' + G.round + ' · ' + tier.label + ' · Puzzle ' + (G.puzzleIndex + 1) + ' / ' + G.puzzleCount;
    $('#scorePill').textContent = G.runningScore + ' pts banked so far';
    var icon = MLT.VaultMaps.TYPE_ICON[G.current.type] || '';
    $('#puzzleName').textContent = (icon ? icon + ' ' : '') + (G.current.obstacleName || PUZZLE_NAMES[G.current.type] || G.current.type);
    $('#clueName').textContent = nameOf(G.current.clueId);
    $('#actionName').textContent = nameOf(G.current.actionId);
    renderStrikes();
    $('#guardOverlay').classList.toggle('hidden', !(G.guardUntil && Date.now() < G.guardUntil));
  }

  function renderStrikes() {
    var box = $('#strikesDisplay');
    box.innerHTML = '';
    for (var i = 0; i < 3; i++) box.appendChild(el('i', { class: i < G.strikes ? 'lit' : '', text: '⬤' }));
  }

  function renderChoice() {
    var last = G.recap[G.recap.length - 1];
    var nextTier = tierFor(G.allIns + 1);
    var md = currentMapDef();
    $('#choiceRound').textContent = md.emoji + ' ' + md.name + ' — Round ' + G.round + ' cleared!';
    $('#choiceScore').textContent = '+' + last.pts + ' pts this round';
    $('#choiceTotal').textContent = G.runningScore + ' pts total — unbanked until you Walk';
    $('#nextTierLabel').textContent = nextTier.label;
    $('#nextTierDetail').textContent = nextTier.puzzleCount + ' puzzles · ' + nextTier.secondsPerPuzzle + 's each' +
      (nextTier.guardEvents ? ' · guards on patrol' : '') + ' · next heist drawn blind';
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
      clock.classList.toggle('urgent', left <= 20000);

      if (G.nextGuardAt && !G.guardUntil && Date.now() >= G.nextGuardAt) {
        G.guardUntil = Date.now() + 5000;
        A.sfx('buzz');
        save(); renderRound(); broadcast(true);
      } else if (G.guardUntil && Date.now() >= G.guardUntil) {
        G.guardUntil = null;
        G.nextGuardAt = Date.now() + 15000 + Math.random() * 10000;
        save(); renderRound(); broadcast(true);
      }

      if (left <= 0 && G.phase === 'round') { finishRun('busted-time'); return; }
    }
    tick();
    clockTimer = setInterval(tick, 500);
  }

  var RESULT_COPY = {
    walked: { kicker: 'Crew walked', title: 'Banked it!', sub: 'Smart call — the score is locked in.' },
    'busted-strikes': { kicker: 'Busted', title: 'Caught', sub: 'Three wrong moves and the whole run\u2019s unbanked total is gone.' },
    'busted-time': { kicker: 'Busted', title: "Time's up", sub: 'The clock beat you to it — the whole run\u2019s unbanked total is gone.' },
    abandoned: { kicker: 'Run abandoned', title: 'Run abandoned', sub: 'Not enough people left in the room to keep going.' }
  };

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var copy = RESULT_COPY[G.result] || RESULT_COPY['busted-time'];
    $('#finalKicker').textContent = copy.kicker;
    $('#finalTitle').textContent = copy.title;
    $('#finalSub').textContent = copy.sub + (G.result === 'walked' ? ' Final score: ' + G.bankedTotal + ' pts.' : '');

    MLT.Celebrate.vaultRun(G.result === 'walked');

    var box = $('#recap');
    box.innerHTML = '';
    G.recap.forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: 'Round ' + r.round + ' · ' + (r.mapEmoji ? r.mapEmoji + ' ' : '') + (r.mapName || '') + ' · ' + r.tier }),
        el('span', { class: 'tiny', text: r.cleared + ' puzzles · ' + r.strikes + ' strikes · ' + r.elapsed + 's · +' + r.pts + ' pts' })
      ]));
    });
    if (window.MLT.VaultLeaderboard) window.MLT.VaultLeaderboard.render($('#finalLeaderboardBox'));
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'round') renderRound();
    else if (G.phase === 'choice') renderChoice();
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
    MLT.toast('Tester mode isn\u2019t wired up for Vault Run yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'vault-run', bus: bus, G: G }, startGame); });
  $('#btnAllIn').addEventListener('click', function () { A.ready(); goAllIn(); });
  $('#btnWalk').addEventListener('click', function () { A.ready(); walkAway(); });
  $('#btnAgain').addEventListener('click', function () {
    G.phase = 'lobby';
    G.round = 0; G.allIns = 0; G.runningScore = 0; G.bankedTotal = 0;
    G.current = null; G.strikes = 0; G.recap = []; G.result = null; G.endsAt = null;
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  });
  $('#btnHome').addEventListener('click', newRoom);

  $('#crewName').value = G.crewName;

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && saved.phase === 'round') enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
