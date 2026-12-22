(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'vr.me.v1' + (slot ? '.' + slot : '');
  var WIRE_HEX = { red: '#ff3b3b', blue: '#2d8bff', yellow: '#ffd23f', green: '#3dff9e', white: '#f2f2f2', black: '#2a2a2a' };
  var PUZZLE_NAMES = { wires: '🧵 Wire Cutters', dials: '🎛️ Symbol Dial', keypad: '🔢 Keypad Riddle', lasers: '📡 Laser Grid', plates: '🦶 Pressure Plates' };

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var helloTimer = null;
  var isPending = false;
  var leaving = false;
  var confettied = false;

  var myRole = null;
  var dialPos = null;
  var keyEntry = '';
  var plateOrder = null;
  var submittedAt = null;
  var LASER_HEX = { red: '#ff3b3b', green: '#3dff9e', blue: '#2d8bff', amber: '#ffbf3f' };
  var BRIGHT_DOTS = { 1: '●○○', 2: '●●○', 3: '●●●' };
  function mapBadgeText(s) { return s && s.mapEmoji ? s.mapEmoji + ' ' + s.mapName + ' · ' : ''; }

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
    MLT.Briefing.attach(bus, me, 'vault-run');
    bus.onStatus(function (s) { if (s === 'online') sayHello(); });
    MLT.startHeartbeat(bus, function () { return me.id; }, 15000);
    MLT.watchHostLiveness(bus, { getPhase: function () { return S && S.phase; } });

    show('wait');
    $('#waitKicker').textContent = 'Lobby';
    $('#waitHi').textContent = "You're in, " + name + '!';
    $('#specBox').classList.add('hidden');
    $('#waitPlayers').classList.remove('hidden');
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
    S = null; lastSeq = -1; myRole = null; dialPos = null; keyEntry = ''; submittedAt = null;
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
      MLT.toast('Room is full (10/10) — try another room');
      return;
    }
    if (m.t === 'pending' && m.to === me.id) {
      isPending = true;
      show('wait');
      $('#waitKicker').textContent = 'Lobby';
      $('#waitHi').textContent = "You're in, " + me.name + '!';
      $('#waitMsg').textContent = '✋ Waiting for the host to let you in…';
      $('#specBox').classList.add('hidden');
      $('#waitPlayers').classList.remove('hidden');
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
    if (m.t === 'role' && m.to === me.id) {
      myRole = { type: m.puzzleType, startedAt: m.startedAt, data: m.data, role: m.role };
      if (myRole.type === 'dials' && m.role === 'action') dialPos = myRole.data.start.slice();
      keyEntry = '';
      plateOrder = [];
      submittedAt = null;
      if (S) render();
      return;
    }
    if (m.t === 'strike' && m.to === me.id) {
      A.sfx('buzz');
      MLT.toast('✗ Not quite — fresh one coming up');
      return;
    }
    if (m.t === 'solved' && m.to === me.id) {
      A.sfx('winner');
      return;
    }
    if (m.t !== 'state') return;
    if (typeof m.seq === 'number' && m.seq <= lastSeq) return;
    lastSeq = m.seq;
    if (typeof m.now === 'number') skew = m.now - Date.now();
    S = m.s;
    var amIIn = S.players.some(function (p) { return p.id === me.id; });
    if (isPending && !amIIn) return;
    isPending = false;
    if (!leaving && !amIIn) sayHello();
    render();
  }

  function playerName(id) {
    var p = (S.players || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : '—';
  }

  /* ------------------------------------------------------------------ */
  /* ---- host remote ---- */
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
    if (S.phase === 'lobby') btn('Start the run', 'start', { primary: true, disabled: S.players.length < 2 });
    else if (S.phase === 'choice') {
      btn('Walk away', 'walk', { primary: false });
      btn('All In →', 'allin', { primary: true });
    }
  }

  /* ------------------------------------------------------------------ */
  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderLobbyWait(); show('wait'); }
    else if (S.phase === 'round') {
      if (S.clueId === me.id) { renderClue(); show('clue'); }
      else if (S.actionId === me.id) { renderAction(); show('action'); }
      else { renderSpectator(); show('wait'); }
    } else if (S.phase === 'choice') { renderChoice(); show('choice'); }
    else if (S.phase === 'final') { renderFinal(); show('final'); }
  }

  function renderLobbyWait() {
    var box = $('#waitPlayers');
    box.classList.remove('hidden');
    $('#specBox').classList.add('hidden');
    $('#waitKicker').textContent = 'Lobby';
    box.innerHTML = '';
    S.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
      ]));
    });
    $('#waitMsg').textContent = S.players.length < 2 ? 'Waiting for more of the crew…' : 'Waiting for the host to start the run…';
  }

  function strikesHtml(target, strikes) {
    target.innerHTML = '';
    for (var i = 0; i < 3; i++) target.appendChild(el('i', { class: i < (strikes || 0) ? 'lit' : '', text: '⬤' }));
  }

  function renderSpectator() {
    $('#waitKicker').textContent = 'Watching';
    $('#waitHi').textContent = 'Round ' + S.round + ' in progress';
    $('#waitPlayers').classList.add('hidden');
    $('#specBox').classList.remove('hidden');
    $('#specProgress').textContent = mapBadgeText(S) + (S.tierLabel || '') + ' · Puzzle ' + (S.puzzleIndex + 1) + ' / ' + S.puzzleCount;
    $('#specPuzzleName').textContent = S.obstacleName || PUZZLE_NAMES[S.type] || S.type;
    $('#specClue').textContent = playerName(S.clueId);
    $('#specAction').textContent = playerName(S.actionId);
    strikesHtml($('#specStrikes'), S.strikes);
  }

  function haveFreshRole() { return myRole && S && myRole.startedAt === S.startedAt && myRole.type === S.type; }
  function guardActive() { return !!(S.guardUntil && (Date.now() + skew) < S.guardUntil); }

  function renderClue() {
    $('#clueProgress').textContent = mapBadgeText(S) + (S.tierLabel || '') + ' · Puzzle ' + (S.puzzleIndex + 1) + ' / ' + S.puzzleCount;
    strikesHtml($('#clueStrikes'), S.strikes);
    $('#clueGuard').classList.toggle('hidden', !guardActive());
    var body = $('#clueBody');
    body.innerHTML = '';
    if (!haveFreshRole()) { body.appendChild(el('p', { class: 'tiny', text: 'Getting your info…' })); return; }
    if (myRole.type === 'wires') {
      body.appendChild(el('p', { class: 'brc-rulebig', text: myRole.data.ruleText }));
      body.appendChild(el('p', { class: 'tiny', text: 'Have them read you the wires in order, then tell them which one to cut.' }));
    } else if (myRole.type === 'dials') {
      var row = el('div', { class: 'brc-symbolsbig' });
      myRole.data.target.forEach(function (idx) { row.appendChild(el('span', { text: myRole.data.symbols[idx] })); });
      body.appendChild(el('p', { class: 'tiny', style: 'text-align:center', text: 'This is the target — talk their dials into matching it.' }));
      body.appendChild(row);
    } else if (myRole.type === 'keypad') {
      body.appendChild(el('p', { class: 'tiny', style: 'text-align:center', text: 'Read this out, one digit at a time.' }));
      body.appendChild(el('div', { class: 'brc-codebig', text: myRole.data.code }));
    } else if (myRole.type === 'lasers') {
      body.appendChild(el('p', { class: 'brc-rulebig', text: myRole.data.ruleText }));
      body.appendChild(el('p', { class: 'tiny', text: 'Have them read off each beam\u2019s color and brightness in order, then tell them which one to cut.' }));
    } else if (myRole.type === 'plates') {
      body.appendChild(el('p', { class: 'brc-rulebig', text: myRole.data.ruleText }));
      body.appendChild(el('p', { class: 'tiny', text: 'Have them read off every plate\u2019s weight, then call out the full stepping order.' }));
    }
  }

  function renderAction() {
    $('#actionProgress').textContent = mapBadgeText(S) + (S.tierLabel || '') + ' · Puzzle ' + (S.puzzleIndex + 1) + ' / ' + S.puzzleCount;
    strikesHtml($('#actionStrikes'), S.strikes);
    $('#actionGuard').classList.toggle('hidden', !guardActive());
    var frozen = guardActive();
    var body = $('#actionBody');
    body.innerHTML = '';
    if (!haveFreshRole()) { body.appendChild(el('p', { class: 'tiny', text: 'Getting your panel…' })); return; }
    var already = submittedAt === myRole.startedAt;

    if (myRole.type === 'wires') {
      var wrap = el('div', { class: 'brc-wirerow' });
      myRole.data.wires.forEach(function (color, i) {
        wrap.appendChild(el('button', {
          class: 'brc-wire', disabled: (already || frozen) ? 'disabled' : null,
          onclick: function () { commitAnswer(i); },
          style: (already || frozen) ? 'opacity:.5' : ''
        }, [
          el('span', { class: 'idx', text: String(i + 1) }),
          el('span', { class: 'swatch', style: 'background:' + (WIRE_HEX[color] || '#999') }),
          el('span', { text: color })
        ]));
      });
      body.appendChild(el('p', { class: 'tiny', text: 'Read these off in order to whoever has the rulebook, then cut the one they say.' }));
      body.appendChild(wrap);

    } else if (myRole.type === 'dials') {
      var dwrap = el('div', { class: 'brc-dials' });
      dialPos.forEach(function (idx, i) {
        dwrap.appendChild(el('div', { class: 'brc-dial', onclick: function () { if (!frozen) spinDial(i); } }, [
          el('div', { class: 'sym', text: myRole.data.symbols[idx] }),
          el('div', { class: 'lbl', text: 'Dial ' + (i + 1) }),
        ]));
      });
      body.appendChild(el('p', { class: 'tiny', text: "Tap a dial to cycle it. Describe each one — you can't see the target." }));
      body.appendChild(dwrap);

    } else if (myRole.type === 'keypad') {
      body.appendChild(el('p', { class: 'tiny', text: "Listen for the code, digit by digit, and type it in below." }));
      body.appendChild(el('div', { class: 'brc-entry', text: keyEntry || '····'.slice(0, myRole.data.length) }));
      var kp = el('div', { class: 'brc-keypad' });
      for (var d = 1; d <= 9; d++) (function (dig) {
        kp.appendChild(el('button', { disabled: frozen ? 'disabled' : null, text: String(dig), onclick: function () { pressDigit(dig); } }));
      })(d);
      kp.appendChild(el('button', { disabled: frozen ? 'disabled' : null, text: 'Clear', onclick: function () { keyEntry = ''; renderAction(); } }));
      kp.appendChild(el('button', { disabled: frozen ? 'disabled' : null, text: '0', onclick: function () { pressDigit(0); } }));
      kp.appendChild(el('button', {
        text: already ? '…' : 'Enter', disabled: (already || frozen) ? 'disabled' : null,
        onclick: function () { if (keyEntry.length === myRole.data.length) commitAnswer(keyEntry); else MLT.toast('Enter all ' + myRole.data.length + ' digits'); }
      }));
      body.appendChild(kp);

    } else if (myRole.type === 'lasers') {
      var lwrap = el('div', { class: 'vr-laserrow' });
      myRole.data.beams.forEach(function (beam, i) {
        lwrap.appendChild(el('button', {
          class: 'vr-laser', disabled: (already || frozen) ? 'disabled' : null,
          onclick: function () { commitAnswer(i); },
          style: (already || frozen) ? 'opacity:.5' : ''
        }, [
          el('span', { class: 'idx', text: String(i + 1) }),
          el('span', { class: 'swatch', style: 'background:' + (LASER_HEX[beam.color] || '#999') }),
          el('span', { text: beam.color }),
          el('span', { class: 'lvl', text: BRIGHT_DOTS[beam.level] || '' })
        ]));
      });
      body.appendChild(el('p', { class: 'tiny', text: 'Read these off in order — color and brightness — to whoever has the rulebook, then cut the one they say.' }));
      body.appendChild(lwrap);

    } else if (myRole.type === 'plates') {
      var pwrap = el('div', { class: 'vr-platerow' });
      myRole.data.weights.forEach(function (w, i) {
        var used = plateOrder.indexOf(i) >= 0;
        pwrap.appendChild(el('button', {
          class: 'vr-plate' + (used ? ' used' : ''),
          disabled: (used || already || frozen) ? 'disabled' : null,
          onclick: function () { pressPlate(i); }
        }, [
          el('span', { class: 'w', text: String(w) }),
          used ? el('span', { class: 'ord', text: '#' + (plateOrder.indexOf(i) + 1) }) : null
        ].filter(Boolean)));
      });
      body.appendChild(el('p', { class: 'tiny', text: 'Read off every plate\u2019s weight, then press them in the order you\u2019re told. (' + plateOrder.length + ' / ' + myRole.data.weights.length + ' pressed)' }));
      body.appendChild(pwrap);
      if (plateOrder.length) {
        body.appendChild(el('button', { class: 'ghost mini', text: 'Reset', disabled: (already || frozen) ? 'disabled' : null, onclick: function () { plateOrder = []; renderAction(); } }));
      }
    }
  }

  function pressPlate(i) {
    if (!haveFreshRole() || myRole.type !== 'plates') return;
    if (plateOrder.indexOf(i) >= 0) return;
    plateOrder.push(i);
    A.sfx('tick');
    if (plateOrder.length === myRole.data.weights.length) {
      commitAnswer(plateOrder.slice());
    } else {
      renderAction();
    }
  }

  function spinDial(i) {
    if (!haveFreshRole() || myRole.type !== 'dials') return;
    dialPos[i] = (dialPos[i] + 1) % myRole.data.symbols.length;
    A.sfx('tick');
    renderAction();
    if (bus) bus.send({ t: 'answer', kind: 'check', from: me.id, startedAt: myRole.startedAt, answer: dialPos.slice() });
  }

  function pressDigit(d) {
    if (!haveFreshRole() || myRole.type !== 'keypad') return;
    if (keyEntry.length >= myRole.data.length) return;
    keyEntry += String(d);
    A.sfx('blip');
    renderAction();
  }

  function commitAnswer(answer) {
    if (!haveFreshRole() || !bus) return;
    submittedAt = myRole.startedAt;
    A.sfx('lockin');
    bus.send({ t: 'answer', kind: 'commit', from: me.id, startedAt: myRole.startedAt, answer: answer });
    renderAction();
  }

  function renderChoice() {
    $('#choiceRound').textContent = 'Round ' + S.round + ' cleared!';
    $('#choiceScore').textContent = '+' + S.lastRoundScore + ' pts this round';
    $('#choiceTotal').textContent = S.runningScore + ' pts total — unbanked until the crew Walks';
    if (S.nextTier) {
      $('#nextTierLabel').textContent = S.nextTier.label;
      $('#nextTierDetail').textContent = S.nextTier.puzzleCount + ' puzzles · ' + S.nextTier.secondsPerPuzzle + 's each' +
        (S.nextTier.guardEvents ? ' · guards on patrol' : '');
    }
  }

  var RESULT_COPY = {
    walked: { title: 'Banked it!', sub: 'Smart call — the score is locked in.' },
    'busted-strikes': { title: 'Caught', sub: 'Three wrong moves and the whole run\u2019s unbanked total is gone.' },
    'busted-time': { title: "Time's up", sub: 'The clock beat you to it — the whole run\u2019s unbanked total is gone.' },
    abandoned: { title: 'Run abandoned', sub: 'Not enough people left in the room to keep going.' }
  };

  function renderFinal() {
    var copy = RESULT_COPY[S.result] || RESULT_COPY['busted-time'];
    $('#finalTitle').textContent = copy.title;
    $('#finalSub').textContent = copy.sub + (S.result === 'walked' ? ' Final score: ' + S.bankedTotal + ' pts.' : '');
    if (S.result === 'walked' && !confettied) { confettied = true; MLT.confetti(['#22e6ff', '#ffd23f', '#b6ff3b']); }
    if (S.result !== 'walked') confettied = false;

    var box = $('#recap');
    box.innerHTML = '';
    (S.recap || []).forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: 'Round ' + r.round + ' · ' + (r.mapEmoji ? r.mapEmoji + ' ' : '') + (r.mapName || '') + ' · ' + r.tier }),
        el('span', { class: 'tiny', text: r.cleared + ' puzzles · ' + r.strikes + ' strikes · +' + r.pts + ' pts' })
      ]));
    });
  }

  /* ------------------------------------------------------------------ */
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) { $('#btnSfx').classList.toggle('off', !s.sfx); });
  $('#btnJoin').addEventListener('click', join);
  $('#name').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#name').focus(); });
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
