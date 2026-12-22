(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'wvl.host.v1';
  var ROUND_SECONDS = 60;
  var NUDGE_STEP = 2;

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      roundCount: 8, roundIndex: 0,
      players: [], psychicCounts: {},
      current: null,
      totalPts: 0, maxPts: 0, recap: [],
      host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.psychicCounts) G.psychicCounts = {};
  if (!G.recap) G.recap = [];
  if (G.totalPts === undefined) G.totalPts = 0;
  if (G.maxPts === undefined) G.maxPts = 0;
  if (!G.roundCount) G.roundCount = 8;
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
    MLT.announceRoom(dir, { code: G.code, slug: 'wavelength', vis: G.vis, n: G.players.length });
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
    G.roundIndex = 0;
    G.players = [];
    G.pending = [];
    G.psychicCounts = {};
    G.current = null;
    G.totalPts = 0;
    G.maxPts = 0;
    G.recap = [];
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
    show(G.phase === 'round' || G.phase === 'reveal' ? 'round' : G.phase === 'final' ? 'final' : 'lobby');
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
      totalPts: G.totalPts, maxPts: G.maxPts
    };
    if ((G.phase === 'round' || G.phase === 'reveal') && G.current) {
      s.roundIndex = G.roundIndex;
      s.roundCount = G.roundCount;
      s.pair = G.current.pair;
      s.psychicId = G.current.psychicId;
      s.clue = G.current.clue;
      s.startedAt = G.current.startedAt;
      s.landed = G.current.needle;
      s.lockAt = G.current.lockAt;
      s.lockedCount = lockedCount();
      s.eligibleCount = eligiblePlayers().length;
      if (G.phase === 'reveal') {
        s.target = G.current.target;
        s.zone = G.current.zone;
      }
    } else if (G.phase === 'final') {
      s.recap = G.recap;
      s.rating = MLT.Wavelength.syncRating(G.totalPts, G.maxPts);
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
  /* psychic rotation — whoever has been psychic the fewest times goes    */
  /* next, so a long game cycles through everyone roughly evenly.         */
  /* ------------------------------------------------------------------ */
  function psychicScore(id) { return G.psychicCounts[id] || 0; }
  function pickPsychic() {
    var pool = G.players.slice().sort(function (a, b) {
      return (psychicScore(a.id) - psychicScore(b.id)) || (Math.random() - 0.5);
    });
    return pool[0].id;
  }

  /* The dial is one shared value the whole room pushes on together — no
     more per-player pointers to average. eligiblePlayers() is who still
     gets a say in a round (active, not the psychic); the lock-in gate
     resolves the round once all of them have locked, or the clock runs out. */
  function eligiblePlayers() {
    if (!G.current) return [];
    return MLT.activePlayers(G, G.players, 40000).filter(function (p) { return p.id !== G.current.psychicId; });
  }
  function lockedCount() {
    return G.current ? Object.keys(G.current.locked).length : 0;
  }

  function startGame() {
    MLT.Ambient.stop();
    G.roundCount = parseInt($('#roundCount').value, 10) || 8;
    G.roundIndex = -1;
    G.totalPts = 0;
    G.maxPts = 0;
    G.recap = [];
    G.psychicCounts = {};
    G.players.forEach(function (p) { G.psychicCounts[p.id] = 0; });
    save();
    A.ready();
    A.sfx('start');
    A.music('round');
    nextRound();
  }

  function nextRound() {
    G.roundIndex++;
    if (G.roundIndex >= G.roundCount || G.players.length < 2) { finishGame(); return; }
    var psychicId = pickPsychic();
    G.psychicCounts[psychicId] = (G.psychicCounts[psychicId] || 0) + 1;
    G.current = {
      pair: MLT.Wavelength.pickPair(), target: MLT.Wavelength.randomTarget(),
      psychicId: psychicId, clue: '', needle: 50, locked: {},
      startedAt: Date.now(), lockAt: null, zone: null
    };
    G.phase = 'round';
    save();
    show('round');
    renderRound();
    broadcast(true);
    if (bus) bus.send({ t: 'target', to: psychicId, target: G.current.target, pair: G.current.pair });
  }

  function lockRound() {
    if (G.phase !== 'round' || !G.current) return;
    clearInterval(clockTimer);
    var landed = G.current.needle;
    var zone = MLT.Wavelength.scoreFor(G.current.target, landed);
    G.current.lockedLanded = landed;
    G.current.zone = zone;
    G.totalPts += zone.pts;
    G.maxPts += 4;
    G.recap.push({
      index: G.roundIndex, pair: G.current.pair, clue: G.current.clue,
      target: G.current.target, landed: landed, pts: zone.pts, zoneLabel: zone.label,
      psychicName: nameOf(G.current.psychicId)
    });
    G.phase = 'reveal';
    save();
    show('round');
    renderRound();
    broadcast(true);
    A.sfx(zone.pts >= 3 ? 'winner' : (zone.pts >= 1 ? 'reveal' : 'buzz'));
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
        if (G.phase === 'round' && G.current && m.from === G.current.psychicId) {
          if (bus) bus.send({ t: 'target', to: m.from, target: G.current.target, pair: G.current.pair });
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
        var wasPsychic = (G.phase === 'round' || G.phase === 'reveal') && G.current && m.from === G.current.psychicId;
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye'); save();
        if (G.phase === 'round' && wasPsychic) {
          if (G.players.length < 2) { finishGame(); return; }
          G.roundIndex--; /* nextRound() will re-increment it */
          nextRound();
        } else if (G.phase === 'round' && G.current && G.current.lockAt) {
          delete G.current.locked[m.from];
          var eligible = eligiblePlayers();
          if (eligible.length && eligible.every(function (p) { return G.current.locked[p.id]; })) {
            lockRound();
          } else {
            renderAll(); broadcast(true);
          }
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
      else if (m.do === 'next' && G.phase === 'reveal') nextRound();

    } else if (m.t === 'clue') {
      if (G.phase !== 'round' || !G.current) return;
      if (m.from !== G.current.psychicId) return;
      if (G.current.lockAt) return; /* already submitted */
      var text = String(m.text || '').trim().slice(0, 80);
      if (!text) return;
      G.current.clue = text;
      G.current.lockAt = Date.now() + ROUND_SECONDS * 1000;
      save();
      renderRound();
      broadcast(true);
      runClock();
      A.sfx('pick');

    } else if (m.t === 'nudge') {
      if (G.phase !== 'round' || !G.current || !G.current.lockAt) return;
      if (m.from === G.current.psychicId) return;
      if (!playerById(m.from)) return;
      if (G.current.locked[m.from]) return; /* locked players stop moving the needle */
      G.current.needle = Math.max(0, Math.min(100, G.current.needle + (m.dir > 0 ? NUDGE_STEP : -NUDGE_STEP)));
      renderRound();
      broadcast(false);

    } else if (m.t === 'lock') {
      if (G.phase !== 'round' || !G.current || !G.current.lockAt) return;
      if (m.from === G.current.psychicId) return;
      if (!playerById(m.from)) return;
      if (G.current.locked[m.from]) return;
      G.current.locked[m.from] = true;
      A.sfx('lockin');
      var eligible = eligiblePlayers();
      if (eligible.length && eligible.every(function (p) { return G.current.locked[p.id]; })) {
        lockRound();
      } else {
        save(); renderRound(); broadcast(true);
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
    MLT.Ambient.start('wavelength');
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

  function renderRound() {
    if (!G.current) return;
    $('#roundProgress').textContent = 'Round ' + (G.roundIndex + 1) + ' / ' + G.roundCount;
    $('#scorePill').textContent = G.totalPts + ' / ' + G.maxPts + ' pts';
    $('#pairLeft').textContent = G.current.pair[0];
    $('#pairRight').textContent = G.current.pair[1];
    var landed = G.phase === 'reveal' ? G.current.lockedLanded : G.current.needle;
    $('#dialFill').style.left = landed + '%';

    if (!G.current.lockAt) {
      $('#clueWait').classList.remove('hidden');
      $('#clueWaitName').textContent = nameOf(G.current.psychicId);
      $('#liveClue').classList.add('hidden');
      $('#targetMark').classList.add('hidden');
      $('#lockWait').classList.add('hidden');
    } else {
      $('#liveClue').classList.remove('hidden');
      $('#liveClue').textContent = '“' + G.current.clue + '”';
      $('#clueWait').classList.add('hidden');
    }
    if (G.phase === 'reveal') {
      $('#targetMark').classList.remove('hidden');
      $('#targetMark').style.left = G.current.target + '%';
      $('#revealBox').classList.remove('hidden');
      $('#revealZone').textContent = G.current.zone.label + ' — +' + G.current.zone.pts + ' pt' + (G.current.zone.pts === 1 ? '' : 's');
      $('#btnNextRound').disabled = false;
      $('#lockWait').classList.add('hidden');
    } else {
      $('#targetMark').classList.add('hidden');
      $('#revealBox').classList.add('hidden');
      if (G.current.lockAt) {
        $('#lockWait').classList.remove('hidden');
        $('#lockStatus').textContent = lockedCount() + ' / ' + eligiblePlayers().length;
      }
    }

    var box = $('#roundPlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      var isPsychic = p.id === G.current.psychicId;
      box.appendChild(el('span', { class: 'chip' + (isPsychic ? ' remote' : '') }, [
        avatar(p.name, i, null, p),
        el('span', { text: p.name + (isPsychic ? ' 📡' : '') })
      ]));
    });
  }

  var clockTimer = null;
  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#clock');
    function tick() {
      if (!G.current || !G.current.lockAt) { clock.textContent = ''; return; }
      var left = Math.max(0, G.current.lockAt - Date.now());
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5000);
      if (left <= 0) { lockRound(); return; }
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function renderFinal() {
    MLT.renderPlaylistCTA({ playlist: PLAYLIST, code: G.code, players: G.players, bus: bus, send: function (m) { if (bus) bus.send(m); } });
    var rating = MLT.Wavelength.syncRating(G.totalPts, G.maxPts);
    $('#finalTitle').textContent = rating.label;
    $('#finalSub').textContent = rating.blurb + ' Final score: ' + G.totalPts + ' / ' + G.maxPts + ' points.';
    MLT.confetti(['#22e6ff', '#9d6bff', '#ffd23f']);
    MLT.Celebrate.wavelength();

    var box = $('#recap');
    box.innerHTML = '';
    G.recap.forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: r.pair[0] + ' ↔ ' + r.pair[1] + ' · "' + r.clue + '" — ' + r.psychicName }),
        el('span', { class: 'tiny', text: r.zoneLabel + ' · +' + r.pts })
      ]));
    });
  }

  function renderAll() {
    if (G.phase === 'lobby') renderLobby();
    else if (G.phase === 'round' || G.phase === 'reveal') renderRound();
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
    MLT.toast('Tester mode isn\u2019t wired up for Wavelength Sync yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnSettings').addEventListener('click', function () { $('#settings').classList.toggle('hidden'); });
  $('#btnStart').addEventListener('click', function () { A.ready(); MLT.Briefing.hostGate({ slug: 'wavelength', bus: bus, G: G }, startGame); });
  $('#btnNextRound').addEventListener('click', function () { if (G.phase === 'reveal') nextRound(); });
  $('#btnAgain').addEventListener('click', function () {
    G.phase = 'lobby';
    G.roundIndex = 0; G.current = null; G.totalPts = 0; G.maxPts = 0; G.recap = [];
    save();
    show('lobby'); renderLobby(); broadcast(true);
    A.music('lobby');
  });
  $('#btnHome').addEventListener('click', newRoom);

  $('#roundCount').value = String(G.roundCount);

  if (PLAYLIST_MODE) newRoom((MLT.qs('r') || '').toUpperCase(), wantVis);
  else if (wantNew) newRoom(null, wantVis);
  else if (saved && (saved.phase === 'round' || saved.phase === 'reveal')) enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
