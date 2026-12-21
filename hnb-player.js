(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'hnb.me.v1' + (slot ? '.' + slot : '');
  var COLOR_DOT = { red: '🔴', yellow: '🟡', green: '🟢', blue: '🔵', white: '⚪' };
  var COLORS = ['red', 'yellow', 'green', 'blue', 'white'];
  var NUMBERS = [1, 2, 3, 4, 5];

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var helloTimer = null;
  var isPending = false;
  var leaving = false;

  var myHand = [];       /* [{id,colorKnown,numberKnown}] — my own, never a color/number value */
  var othersHands = {};  /* {playerId: [{id,color,number,colorKnown,numberKnown}]} */
  var mode = null;       /* null | 'play' | 'discard' | 'hint' */
  var hintTarget = null;

  var urlCode = (MLT.qs('r') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  $('#code').value = urlCode || me.code || '';
  $('#name').value = me.name || '';
  if (!me.name && MLT.qs('nm')) $('#name').value = MLT.qs('nm');
  if (MLT.qs('auto') === '1' && urlCode && $('#name').value) {
    setTimeout(join, 30);
  } else {
    setTimeout(function () {
      var f = $('#code').value ? $('#name') : $('#code');
      if (f && document.activeElement !== f) f.focus();
    }, 50);
  }

  /* ------------------------------------------------------------------ */
  function join() {
    var code = ($('#code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    var name = ($('#name').value || '').trim().slice(0, 18);
    if (code.length !== 4) { MLT.toast('Enter the 4-character room code'); $('#code').focus(); return; }
    if (!name) { MLT.toast('Enter your name'); $('#name').focus(); return; }

    me.code = code; me.name = name;
    MLT.store(SAVE, me);

    A.ready();
    A.sfx('join');
    $('#status').classList.remove('hidden');
    bus = MLT.createBus({ code: code, role: 'player' });
    MLT.wireStatus(bus, $('#status'));
    bus.on(onMessage);
    bus.onStatus(function (s) { if (s === 'online') sayHello(); });
    MLT.startHeartbeat(bus, function () { return me.id; }, 15000);
    MLT.watchHostLiveness(bus, { getPhase: function () { return S && S.phase; } });

    show('wait');
    $('#waitHi').textContent = "You're in, " + name + '!';
    sayHello();
    clearInterval(helloTimer);
    var helloAttempts = 0, noticedSlow = false;
    helloTimer = setInterval(function () {
      if (S) return;
      helloAttempts++;
      sayHello();
      if (!noticedSlow && helloAttempts >= 3) {
        noticedSlow = true;
        MLT.toast('Still trying to reach that room — double-check the code on the big screen');
      }
    }, 5000);
  }

  function sayHello() {
    if (bus) bus.send({ t: 'hello', from: me.id, name: me.name, emoji: MLT.avatarPref().emoji, color: MLT.avatarPref().color });
  }

  function roomClosed() {
    clearInterval(helloTimer);
    if (bus) { bus.close(); bus = null; }
    S = null; lastSeq = -1; myHand = []; othersHands = {}; mode = null; hintTarget = null;
    $('#status').classList.add('hidden');
    $('#hostBar').classList.add('hidden');
    $('#hostBtns').dataset.sig = '';
    document.body.classList.remove('has-host');
    A.sfx('bye');
    show('join');
    MLT.toast('The host opened a new room — ask for the new code');
  }

  function onMessage(m) {
    if (MLT.handleAdvance(m, me.name)) return;
    if (m.t === 'closed') { roomClosed(); return; }
    if (m.t === 'full' && m.to === me.id) {
      MLT.toast('Room is full (6/6) — try another room');
      return;
    }
    if (m.t === 'pending' && m.to === me.id) {
      isPending = true;
      show('wait');
      $('#waitHi').textContent = "You're in, " + me.name + '!';
      $('#waitMsg').textContent = '✋ Waiting for the host to let you in…';
      return;
    }
    if (m.t === 'declined' && m.to === me.id) {
      isPending = false;
      clearInterval(helloTimer);
      if (bus) { bus.close(); bus = null; }
      show('join');
      MLT.toast("The host didn't let you in this time");
      return;
    }
    if (m.t === 'hands' && m.to === me.id) {
      myHand = m.mine;
      othersHands = m.others;
      if (S) render();
      return;
    }
    if (m.t !== 'state') return;
    if (typeof m.seq === 'number' && m.seq <= lastSeq) return;
    lastSeq = m.seq;
    if (typeof m.now === 'number') skew = m.now - Date.now();
    var prevTurn = S && S.turnPlayerId;
    S = m.s;
    if (S.turnPlayerId && S.turnPlayerId !== prevTurn) { mode = null; hintTarget = null; }
    var amIIn = S.players.some(function (p) { return p.id === me.id; });
    if (isPending && !amIIn) return;
    isPending = false;
    if (!leaving && !amIIn) sayHello();
    render();
  }

  /* ------------------------------------------------------------------ */
  /* host remote */
  var cmdN = 0;
  function cmd(d) {
    if (!bus) return;
    cmdN = Math.max(cmdN + 1, Date.now());
    bus.send({ t: 'cmd', from: me.id, do: d, n: cmdN });
    A.sfx('blip');
  }
  function renderHostBar() {
    var mine = !!(S && S.host === me.id);
    $('#hostBar').classList.toggle('hidden', !mine);
    document.body.classList.toggle('has-host', mine);
    if (!mine) return;
    var wrap = $('#hostBtns');
    var sig = S.phase + '|' + S.players.length;
    if (wrap.dataset.sig === sig) return;
    wrap.dataset.sig = sig;
    wrap.innerHTML = '';
    function btn(label, action, opts) {
      opts = opts || {};
      wrap.appendChild(el('button', {
        class: opts.primary ? '' : 'ghost mini',
        disabled: opts.disabled ? 'disabled' : null,
        text: label,
        onclick: function () { cmd(action); }
      }));
    }
    if (S.phase === 'lobby') btn('Start game', 'start', { primary: true, disabled: S.players.length < 2 });
    else if (S.phase === 'final') btn('Run it back', 'again', { primary: true });
  }

  /* ------------------------------------------------------------------ */
  function myTurn() { return S && S.phase === 'playing' && S.turnPlayerId === me.id; }

  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'playing') { renderGame(); show('game'); }
    else if (S.phase === 'final') { renderFinal(); show('final'); }
  }

  function renderWait() {
    var box = $('#waitPlayers');
    box.innerHTML = '';
    S.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
      ]));
    });
    $('#waitMsg').textContent = S.players.length < 2 ? 'Waiting for more players…' : 'Waiting for the host to start…';
  }

  function nameOf(id) {
    var p = (S.players || []).find(function (p) { return p.id === id; });
    return p ? p.name : '—';
  }
  function colorHex(c) {
    return { red: '#ff3b5c', yellow: '#ffd23f', green: '#3dff9e', blue: '#22e6ff', white: '#f2f6ff' }[c] || '#999';
  }

  function renderGame() {
    var stackRow = $('#stackRow');
    stackRow.innerHTML = '';
    COLORS.forEach(function (c) {
      stackRow.appendChild(el('div', { class: 'hnb-stackcol' }, [
        el('div', { class: 'hnb-dot', text: COLOR_DOT[c] }),
        el('div', { class: 'hnb-stacknum', text: String((S.stacks && S.stacks[c]) || 0) })
      ]));
    });
    $('#hintTokens').textContent = S.hintTokens + ' / ' + S.maxHints;
    var strikesBox = $('#strikesDisplay');
    strikesBox.innerHTML = '';
    for (var i = 0; i < S.maxStrikes; i++) strikesBox.appendChild(el('i', { class: i < S.strikes ? 'lit' : '', text: '✕' }));
    $('#deckCount').textContent = S.deckCount;
    $('#lastAction').textContent = S.lastAction ? S.lastAction.text : '';
    $('#finalTurnsNote').classList.toggle('hidden', S.finalTurnsLeft === null || S.finalTurnsLeft === undefined);
    if (S.finalTurnsLeft) $('#finalTurnsNote').textContent = 'Deck\u2019s out \u2014 ' + S.finalTurnsLeft + ' turn' + (S.finalTurnsLeft === 1 ? '' : 's') + ' left.';

    var turnBanner = $('#turnBanner');
    if (myTurn()) { turnBanner.textContent = 'Your turn!'; turnBanner.classList.add('mine'); }
    else { turnBanner.textContent = nameOf(S.turnPlayerId) + '\u2019s turn'; turnBanner.classList.remove('mine'); }

    renderMyHand();
    renderOthers();
    renderActionPanel();
  }

  function renderMyHand() {
    var box = $('#myHand');
    box.innerHTML = '';
    myHand.forEach(function (c, i) {
      var armed = (mode === 'play' || mode === 'discard') && myTurn() && c;
      var btn = el('button', {
        class: 'hnb-card mine' + (!c ? ' empty' : '') + (armed ? ' armed' : ''),
        disabled: !armed ? 'true' : null
      }, [
        el('span', { class: 'hnb-cardline', text: c ? (c.colorKnown ? COLOR_DOT[c.colorKnown] : '❔') : '' }),
        el('span', { class: 'hnb-cardnum', text: c ? (c.numberKnown ? String(c.numberKnown) : '?') : '' })
      ]);
      if (armed) {
        btn.addEventListener('click', function () {
          if (mode === 'play') { bus.send({ t: 'play', from: me.id, index: i }); A.sfx('lockin'); }
          else { bus.send({ t: 'discard', from: me.id, index: i }); A.sfx('whoosh'); }
          mode = null; render();
        });
      }
      box.appendChild(btn);
    });
  }

  function renderOthers() {
    var box = $('#othersHands');
    box.innerHTML = '';
    (S.players || []).forEach(function (p, i) {
      if (p.id === me.id) return;
      var hand = othersHands[p.id] || [];
      var row = el('div', { class: 'hnb-otherrow' + (S.turnPlayerId === p.id ? ' turn' : '') }, [
        el('div', { class: 'row tight' }, [avatar(p.name, i, null, p), el('span', { text: p.name + (S.turnPlayerId === p.id ? ' 🎆' : '') })]),
        el('div', { class: 'row tight' }, hand.map(function (c) {
          if (!c) return el('span', { class: 'hnb-card full empty' });
          return el('span', { class: 'hnb-card full', style: 'border-color:' + colorHex(c.color) }, [
            el('span', { text: COLOR_DOT[c.color] }), el('span', { text: String(c.number) })
          ]);
        }))
      ]);
      if (mode === 'hint' && myTurn()) {
        row.classList.add('pickable');
        if (hintTarget === p.id) row.classList.add('picked');
        row.addEventListener('click', function () { hintTarget = p.id; render(); });
      }
      box.appendChild(row);
    });
  }

  function renderActionPanel() {
    var panel = $('#actionPanel');
    var mine = myTurn();
    panel.classList.toggle('hidden', !mine);
    if (!mine) return;

    $('#btnModePlay').classList.toggle('active', mode === 'play');
    $('#btnModeDiscard').classList.toggle('active', mode === 'discard');
    $('#btnModeHint').classList.toggle('active', mode === 'hint');
    $('#btnModeDiscard').disabled = S.hintTokens >= S.maxHints;
    $('#modeHint').textContent =
      mode === 'play' ? 'Tap one of your own cards to play it blind.' :
      mode === 'discard' ? 'Tap one of your own cards to discard it and get a hint token back.' :
      mode === 'hint' ? (hintTarget ? 'Pick a color or number to tell ' + nameOf(hintTarget) + '.' : 'Tap a player below to hint them.') :
      'Choose Play, Discard, or Hint.';

    var hintValues = $('#hintValues');
    hintValues.innerHTML = '';
    hintValues.classList.toggle('hidden', !(mode === 'hint' && hintTarget));
    if (mode === 'hint' && hintTarget) {
      var hand = othersHands[hintTarget] || [];
      var colorsPresent = {}, numbersPresent = {};
      hand.forEach(function (c) { if (c) { colorsPresent[c.color] = true; numbersPresent[c.number] = true; } });
      COLORS.forEach(function (c) {
        if (!colorsPresent[c]) return;
        hintValues.appendChild(el('button', {
          class: 'ghost mini', text: COLOR_DOT[c] + ' ' + c,
          onclick: function () { bus.send({ t: 'hint', from: me.id, to: hintTarget, kind: 'color', value: c }); A.sfx('pick'); mode = null; hintTarget = null; render(); }
        }));
      });
      NUMBERS.forEach(function (n) {
        if (!numbersPresent[n]) return;
        hintValues.appendChild(el('button', {
          class: 'ghost mini', text: String(n),
          onclick: function () { bus.send({ t: 'hint', from: me.id, to: hintTarget, kind: 'number', value: n }); A.sfx('pick'); mode = null; hintTarget = null; render(); }
        }));
      });
    }
  }

  function renderFinal() {
    var rating = S.rating || { label: '—', blurb: '' };
    $('#finalTitle').textContent = rating.label + ' — ' + S.score + ' / 25';
    $('#finalSub').textContent = rating.blurb;
    var box = $('#finalStacks');
    box.innerHTML = '';
    COLORS.forEach(function (c) {
      box.appendChild(el('div', { class: 'hnb-stackcol' }, [
        el('div', { class: 'hnb-dot', text: COLOR_DOT[c] }),
        el('div', { class: 'hnb-stacknum', text: String((S.stacks && S.stacks[c]) || 0) })
      ]));
    });
    if (S.result === 'perfect') A.sfx('gameover'); else if (S.result === 'strikes') A.sfx('buzz');
  }

  /* ------------------------------------------------------------------ */
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) { $('#btnSfx').classList.toggle('off', !s.sfx); });
  $('#btnJoin').addEventListener('click', join);
  $('#name').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#name').focus(); });
  $('#btnModePlay').addEventListener('click', function () { mode = (mode === 'play') ? null : 'play'; hintTarget = null; render(); });
  $('#btnModeDiscard').addEventListener('click', function () { mode = (mode === 'discard') ? null : 'discard'; hintTarget = null; render(); });
  $('#btnModeHint').addEventListener('click', function () { mode = (mode === 'hint') ? null : 'hint'; hintTarget = null; render(); });
  $('#btnLeave').addEventListener('click', function () {
    leaving = true;
    clearInterval(helloTimer);
    if (bus) bus.send({ t: 'bye', from: me.id });
    setTimeout(function () { location.href = location.pathname; }, 250);
  });
  window.addEventListener('pagehide', function () {
    if (bus && S && S.phase === 'lobby') bus.send({ t: 'bye', from: me.id });
  });

  window.__me = me;
})();
