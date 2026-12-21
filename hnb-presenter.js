(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var SAVE = 'hnb.host.v1';
  var H = MLT.Hanabi;
  var COLOR_DOT = { red: '🔴', yellow: '🟡', green: '🟢', blue: '🔵', white: '⚪' };

  /* ------------------------------------------------------------------ */
  /* state                                                               */
  /* ------------------------------------------------------------------ */
  function blankGame() {
    return {
      code: randomCode(), seq: 0, phase: 'lobby',
      players: [], turnOrder: [], turnIndex: 0,
      deck: [], hands: {}, hintsRevealed: {},
      stacks: { red: 0, yellow: 0, green: 0, blue: 0, white: 0 },
      hintTokens: H.MAX_HINTS, strikes: 0, discardCount: 0,
      finalTurnsLeft: null, result: null, lastAction: null,
      host: null, lastCmd: 0, lastActivity: Date.now(), lastSeenAt: {},
      vis: 'public', pending: []
    };
  }

  var saved = MLT.store(SAVE);
  var G = saved || blankGame();
  if (!G.turnOrder) G.turnOrder = [];
  if (!G.hands) G.hands = {};
  if (!G.hintsRevealed) G.hintsRevealed = {};
  if (!G.stacks) G.stacks = { red: 0, yellow: 0, green: 0, blue: 0, white: 0 };
  if (G.hintTokens === undefined) G.hintTokens = H.MAX_HINTS;
  if (G.strikes === undefined) G.strikes = 0;
  if (G.discardCount === undefined) G.discardCount = 0;
  if (G.finalTurnsLeft === undefined) G.finalTurnsLeft = null;
  if (G.host === undefined) G.host = null;
  if (!G.lastCmd) G.lastCmd = 0;
  if (!G.lastActivity) G.lastActivity = Date.now();
  if (!G.lastSeenAt) G.lastSeenAt = {};
  if (G.vis !== 'public' && G.vis !== 'private') G.vis = 'public';
  if (!G.pending) G.pending = [];
  save();

  var wantNew = MLT.qs('new') === '1';
  var wantVis = MLT.qs('vis');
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
    G.code = (typeof forceCode === 'string' && /^[A-Z0-9]{4}$/.test(forceCode)) ? forceCode : randomCode();
    G.vis = (vis === 'public' || vis === 'private') ? vis : (G.vis || 'public');
    G.seq = 0;
    G.phase = 'lobby';
    G.players = [];
    G.pending = [];
    G.turnOrder = []; G.turnIndex = 0;
    G.deck = []; G.hands = {}; G.hintsRevealed = {};
    G.stacks = { red: 0, yellow: 0, green: 0, blue: 0, white: 0 };
    G.hintTokens = H.MAX_HINTS; G.strikes = 0; G.discardCount = 0;
    G.finalTurnsLeft = null; G.result = null; G.lastAction = null;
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
    broadcast(true);
    if (G.phase === 'playing') sendAllHands();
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
      $('#startHint').textContent = 'Creating a new room clears the players and the show. Nothing carries over either way.';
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
      host: G.host || null
    };
    if (G.phase === 'playing') {
      s.turnOrder = G.turnOrder;
      s.turnPlayerId = G.turnOrder[G.turnIndex];
      s.deckCount = G.deck.length;
      s.hintTokens = G.hintTokens;
      s.maxHints = H.MAX_HINTS;
      s.strikes = G.strikes;
      s.maxStrikes = H.MAX_STRIKES;
      s.stacks = G.stacks;
      s.discardCount = G.discardCount;
      s.finalTurnsLeft = G.finalTurnsLeft;
      s.lastAction = G.lastAction;
    } else if (G.phase === 'final') {
      s.stacks = G.stacks;
      s.score = score();
      s.rating = H.ratingFor(score());
      s.result = G.result;
      s.strikes = G.strikes;
    }
    return s;
  }

  function score() {
    var total = 0;
    H.COLORS.forEach(function (c) { total += G.stacks[c] || 0; });
    return total;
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
    if (G.players.length >= 6) { if (bus) bus.send({ t: 'full', to: id }); save(); renderLobby(); return; }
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
  /* dealing + per-player hand delivery — the one part of this game       */
  /* that can't ride the normal shared public broadcast, since every       */
  /* player needs a DIFFERENT view: full detail on everyone else's hand,   */
  /* hint-only knowledge about their own. Sent point-to-point, re-sent      */
  /* after every action and on reconnect, same pattern as Breach's 'role'. */
  /* ------------------------------------------------------------------ */
  function dealHands() {
    var order = H.shuffle(G.players.map(function (p) { return p.id; }));
    var deck = H.shuffle(H.buildDeck());
    var handSize = H.handSizeFor(G.players.length);
    var hands = {}, hintsRevealed = {};
    order.forEach(function (id) {
      hands[id] = [];
      hintsRevealed[id] = [];
      for (var i = 0; i < handSize; i++) {
        hands[id].push(deck.pop());
        hintsRevealed[id].push({ colorKnown: null, numberKnown: null });
      }
    });
    G.turnOrder = order;
    G.deck = deck;
    G.hands = hands;
    G.hintsRevealed = hintsRevealed;
  }

  function sendHandsTo(id) {
    if (!bus) return;
    var mine = G.hands[id].map(function (card, i) {
      if (!card) return null;
      return { id: card.id, colorKnown: G.hintsRevealed[id][i].colorKnown, numberKnown: G.hintsRevealed[id][i].numberKnown };
    });
    var others = {};
    G.players.forEach(function (p) {
      if (p.id === id) return;
      others[p.id] = (G.hands[p.id] || []).map(function (card, i) {
        if (!card) return null;
        return { id: card.id, color: card.color, number: card.number, colorKnown: G.hintsRevealed[p.id][i].colorKnown, numberKnown: G.hintsRevealed[p.id][i].numberKnown };
      });
    });
    bus.send({ t: 'hands', to: id, mine: mine, others: others });
  }
  function sendAllHands() {
    G.players.forEach(function (p) { sendHandsTo(p.id); });
  }

  /* ------------------------------------------------------------------ */
  function startGame() {
    if (G.players.length < 2) return;
    dealHands();
    G.phase = 'playing';
    G.turnIndex = 0;
    G.stacks = { red: 0, yellow: 0, green: 0, blue: 0, white: 0 };
    G.hintTokens = H.MAX_HINTS;
    G.strikes = 0;
    G.discardCount = 0;
    G.finalTurnsLeft = null;
    G.result = null;
    G.lastAction = { text: 'The show begins — ' + nameOf(G.turnOrder[0]) + ' goes first.' };
    save();
    show('table');
    renderTable();
    broadcast(true);
    sendAllHands();
    A.ready();
    A.sfx('start');
    A.music('round');
  }

  function drawReplacement(id, index) {
    if (G.deck.length) {
      G.hands[id][index] = G.deck.pop();
      G.hintsRevealed[id][index] = { colorKnown: null, numberKnown: null };
      if (!G.deck.length && G.finalTurnsLeft === null) {
        G.finalTurnsLeft = G.players.length; /* everyone, including the next player, gets one last go */
      }
    } else {
      G.hands[id][index] = null;
      G.hintsRevealed[id][index] = { colorKnown: null, numberKnown: null };
    }
  }

  function advanceTurn() {
    if (G.finalTurnsLeft !== null) {
      G.finalTurnsLeft--;
      if (G.finalTurnsLeft <= 0) { finishGame('complete'); return; }
    }
    if (G.strikes >= H.MAX_STRIKES) { finishGame('strikes'); return; }
    if (score() >= 25) { finishGame('perfect'); return; }
    G.turnIndex = (G.turnIndex + 1) % G.turnOrder.length;
  }

  function finishGame(result) {
    G.phase = 'final';
    G.result = result;
    save();
    show('final');
    renderFinal();
    broadcast(true);
    A.sfx(result === 'perfect' ? 'gameover' : (result === 'strikes' ? 'bye' : 'reveal'));
    A.music(result === 'strikes' ? null : 'victory');
  }

  function doHint(fromId, toId, kind, value) {
    if (G.phase !== 'playing' || G.turnOrder[G.turnIndex] !== fromId) return;
    if (fromId === toId || !playerById(toId)) return;
    if (G.hintTokens <= 0) return;
    var hand = G.hands[toId];
    var idx = H.hintMatches(hand, kind, value);
    if (!idx) return;
    idx.forEach(function (i) {
      if (kind === 'color') G.hintsRevealed[toId][i].colorKnown = value;
      else G.hintsRevealed[toId][i].numberKnown = value;
    });
    G.hintTokens--;
    var valueLabel = kind === 'color' ? (COLOR_DOT[value] || value) + ' ' + value : 'all ' + value + 's';
    G.lastAction = { text: nameOf(fromId) + ' told ' + nameOf(toId) + ' about their ' + valueLabel + ' (' + idx.length + ' card' + (idx.length === 1 ? '' : 's') + ').' };
    advanceTurn();
    save();
    renderAll();
    broadcast(true);
    sendHandsTo(toId);
    A.sfx('pick');
  }

  function doPlay(fromId, index) {
    if (G.phase !== 'playing' || G.turnOrder[G.turnIndex] !== fromId) return;
    var card = G.hands[fromId][index];
    if (!card) return;
    var needed = (G.stacks[card.color] || 0) + 1;
    var ok = card.number === needed;
    if (ok) {
      G.stacks[card.color] = card.number;
      if (card.number === 5 && G.hintTokens < H.MAX_HINTS) G.hintTokens++;
      G.lastAction = { text: nameOf(fromId) + ' played a ' + (COLOR_DOT[card.color] || '') + ' ' + card.number + ' — the ' + card.color + ' stack is now at ' + card.number + '!' };
      A.sfx(card.number === 5 ? 'winner' : 'reveal');
    } else {
      G.strikes++;
      G.discardCount++;
      G.lastAction = { text: nameOf(fromId) + ' misplayed a ' + (COLOR_DOT[card.color] || '') + ' ' + card.number + ' — strike ' + G.strikes + ' / ' + H.MAX_STRIKES + '.' };
      A.sfx('buzz');
    }
    drawReplacement(fromId, index);
    advanceTurn();
    save();
    renderAll();
    broadcast(true);
    sendAllHands();
  }

  function doDiscard(fromId, index) {
    if (G.phase !== 'playing' || G.turnOrder[G.turnIndex] !== fromId) return;
    if (G.hintTokens >= H.MAX_HINTS) return; /* no point discarding at full tokens */
    var card = G.hands[fromId][index];
    if (!card) return;
    G.hintTokens = Math.min(H.MAX_HINTS, G.hintTokens + 1);
    G.discardCount++;
    G.lastAction = { text: nameOf(fromId) + ' discarded a ' + (COLOR_DOT[card.color] || '') + ' ' + card.number + ' for a hint token back.' };
    drawReplacement(fromId, index);
    advanceTurn();
    save();
    renderAll();
    broadcast(true);
    sendAllHands();
    A.sfx('whoosh');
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
        if (G.phase === 'playing') sendHandsTo(m.from);
        return;
      }
      if (G.players.length >= 6) {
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
        var wasCurrent = G.phase === 'playing' && G.turnOrder[G.turnIndex] === m.from;
        G.players.splice(i, 1);
        if (G.host === m.from) G.host = null;
        if (G.players.length === 0) { closeRoom('Everyone left — room closed'); return; }
        A.sfx('bye');
        if (G.phase === 'playing') {
          var ti = G.turnOrder.indexOf(m.from);
          if (ti >= 0) {
            G.turnOrder.splice(ti, 1);
            if (ti < G.turnIndex || (ti === G.turnIndex && wasCurrent)) {
              G.turnIndex = G.turnIndex % Math.max(1, G.turnOrder.length);
            }
          }
          delete G.hands[m.from];
          delete G.hintsRevealed[m.from];
          if (G.turnOrder.length < 2) { save(); finishGame('abandoned'); return; }
        }
        save(); renderAll(); broadcast(true);
        if (G.phase === 'playing') sendAllHands();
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
      else if (m.do === 'again' && G.phase === 'final') resetToLobby();

    } else if (m.t === 'hint') {
      doHint(m.from, m.to, m.kind, m.value);
    } else if (m.t === 'play') {
      doPlay(m.from, m.index);
    } else if (m.t === 'discard') {
      doDiscard(m.from, m.index);
    }
  }

  function resetToLobby() {
    G.phase = 'lobby';
    G.turnOrder = []; G.turnIndex = 0;
    G.deck = []; G.hands = {}; G.hintsRevealed = {};
    G.stacks = { red: 0, yellow: 0, green: 0, blue: 0, white: 0 };
    G.hintTokens = H.MAX_HINTS; G.strikes = 0; G.discardCount = 0;
    G.finalTurnsLeft = null; G.result = null; G.lastAction = null;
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
    $('#btnStart').disabled = G.players.length < 2 || G.players.length > 6;
    $('#lobbyHint').textContent = G.players.length < 2
      ? 'Waiting for people to join… you need 2 to 6.'
      : (G.players.length > 6 ? 'Hanabi tops out at 6 players for this room.' : 'Everyone in? Hit start.');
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

  function renderTable() {
    var stackRow = $('#stackRow');
    stackRow.innerHTML = '';
    H.COLORS.forEach(function (c) {
      stackRow.appendChild(el('div', { class: 'hnb-stackcol' }, [
        el('div', { class: 'hnb-dot', text: COLOR_DOT[c] }),
        el('div', { class: 'hnb-stacknum', text: String(G.stacks[c] || 0) })
      ]));
    });
    $('#hintTokens').textContent = G.hintTokens + ' / ' + H.MAX_HINTS;
    var strikesBox = $('#strikesDisplay');
    strikesBox.innerHTML = '';
    for (var i = 0; i < H.MAX_STRIKES; i++) strikesBox.appendChild(el('i', { class: i < G.strikes ? 'lit' : '', text: '✕' }));
    $('#deckCount').textContent = G.deck.length;
    $('#turnName').textContent = nameOf(G.turnOrder[G.turnIndex]);
    $('#lastAction').textContent = G.lastAction ? G.lastAction.text : '';
    $('#finalTurnsNote').classList.toggle('hidden', G.finalTurnsLeft === null);
    if (G.finalTurnsLeft !== null) $('#finalTurnsNote').textContent = 'Deck\u2019s out \u2014 ' + G.finalTurnsLeft + ' turn' + (G.finalTurnsLeft === 1 ? '' : 's') + ' left.';

    var box = $('#tablePlayers');
    box.innerHTML = '';
    G.players.forEach(function (p, i) {
      var isTurn = G.turnOrder[G.turnIndex] === p.id;
      var hand = (G.hands[p.id] || []).map(function (card) {
        if (!card) return el('span', { class: 'hnb-cardmini empty' });
        return el('span', { class: 'hnb-cardmini', style: 'border-color:' + colorHex(card.color) }, [
          el('span', { text: COLOR_DOT[card.color] }), el('span', { text: String(card.number) })
        ]);
      });
      box.appendChild(el('div', { class: 'chip hnb-playerrow' + (isTurn ? ' remote' : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (isTurn ? ' 🎆' : '') }),
        el('div', { class: 'row tight' }, hand)
      ]));
    });
  }

  function colorHex(c) {
    return { red: '#ff3b5c', yellow: '#ffd23f', green: '#3dff9e', blue: '#22e6ff', white: '#f2f6ff' }[c] || '#999';
  }

  function renderFinal() {
    var rating = H.ratingFor(score());
    $('#finalTitle').textContent = rating.label + ' — ' + score() + ' / 25';
    $('#finalSub').textContent = rating.blurb;
    var box = $('#finalStacks');
    box.innerHTML = '';
    H.COLORS.forEach(function (c) {
      box.appendChild(el('div', { class: 'hnb-stackcol' }, [
        el('div', { class: 'hnb-dot', text: COLOR_DOT[c] }),
        el('div', { class: 'hnb-stacknum', text: String(G.stacks[c] || 0) })
      ]));
    });
    if (G.result === 'perfect') MLT.confetti(['#ff3b5c', '#ffd23f', '#3dff9e', '#22e6ff', '#f2f6ff']);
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
    MLT.toast('Tester mode isn\u2019t wired up for Hanabi Night yet \u2014 join with real phones to try it.');
  });
  $('#btnMusic').addEventListener('click', function () { A.ready(); A.toggleMusic(); });
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) {
    $('#btnMusic').classList.toggle('off', !s.music);
    $('#btnSfx').classList.toggle('off', !s.sfx);
  });
  $('#btnStart').addEventListener('click', function () { A.ready(); startGame(); });
  $('#btnAgain').addEventListener('click', resetToLobby);
  $('#btnHome').addEventListener('click', newRoom);

  if (wantNew) newRoom(null, wantVis);
  else if (saved && saved.phase === 'playing') enterRoom();
  else openStart();

  window.addEventListener('beforeunload', save);
  window.__G = G;
})();
