(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'bal.me.v1' + (slot ? '.' + slot : '');

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var helloTimer = null;
  var isPending = false;
  var leaving = false;

  var inputMode = null;      /* null | 'sensor' | 'buttons' */
  var gammaZero = null;      /* calibration offset for sensor mode */
  var lastSentTilt = 0;
  var lastSentAt = 0;
  var heldDir = 0;           /* -1, 0, 1 — current button hold state */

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
    MLT.Briefing.attach(bus, me, 'balance');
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
    S = null; lastSeq = -1;
    $('#status').classList.add('hidden');
    $('#hostBar').classList.add('hidden');
    $('#hostBtns').dataset.sig = '';
    document.body.classList.remove('has-host');
    A.sfx('bye');
    show('join');
    MLT.toast('The host opened a new room — ask for the new code');
  }

  function myTeam() {
    if (!S) return null;
    var p = S.players.filter(function (x) { return x.id === me.id; })[0];
    return p ? p.team : null;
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
    if (m.t !== 'state') return;
    if (typeof m.seq === 'number' && m.seq <= lastSeq) return;
    lastSeq = m.seq;
    if (typeof m.now === 'number') skew = m.now - Date.now();
    var prevPhase = S && S.phase;
    S = m.s;
    if (S.phase !== prevPhase && S.phase === 'playing') resetTiltInputIfNeeded();
    var amIIn = S.players.some(function (p) { return p.id === me.id; });
    if (isPending && !amIIn) return;
    isPending = false;
    if (!leaving && !amIIn) sayHello();
    render();
  }

  function resetTiltInputIfNeeded() {
    heldDir = 0;
    lastSentTilt = 0;
    lastSentAt = 0;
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
    if (S.phase === 'lobby') btn('Start game', 'start', { primary: true });
    else if (S.phase === 'final') btn('Run it back', 'again', { primary: true });
  }

  /* ------------------------------------------------------------------ */
  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'playing') { renderTable(); show('table'); }
    else if (S.phase === 'final') { renderFinal(); show('final'); }
  }

  function renderWait() {
    var box = $('#waitPlayers');
    box.innerHTML = '';
    S.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' + (p.team ? ' team-' + p.team : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') + (p.team ? ' · Team ' + p.team : '') })
      ]));
    });
    var mine = myTeam();
    $('#waitMsg').textContent = mine
      ? "You're on Team " + mine + " — waiting for the host to start…"
      : 'Waiting for the host to sort teams and start…';
  }

  function renderTable() {
    var mine = myTeam();
    var st = S[mine] || S.A;
    var them = mine === 'A' ? 'B' : 'A';
    var theirSt = S[them] || S.B;

    $('#teamBanner').textContent = 'Team ' + (mine || '—');
    $('#teamBanner').className = 'bal-teambanner' + (mine ? ' team-' + mine : '');
    $('#bankedCount').textContent = st.banked + ' / ' + st.target;
    $('#theirBanked').textContent = 'Team ' + them + ': ' + theirSt.banked + ' / ' + theirSt.target;

    var dropsBox = $('#dropsDisplay');
    dropsBox.innerHTML = '';
    for (var i = 0; i < st.drops; i++) dropsBox.appendChild(el('i', { class: 'lit', text: '💥' }));
    if (!st.drops) dropsBox.appendChild(el('i', { text: '—' }));

    if (st.ball) $('#ballDot').style.left = st.ball.pos + '%';
    if (st.zone) {
      $('#zoneMark').style.left = (st.zone.center - st.zone.radius) + '%';
      $('#zoneMark').style.width = (st.zone.radius * 2) + '%';
      $('#zoneMark').classList.toggle('holding', st.zone.holdStart !== null);
    }

    $('#calibrateBox').classList.toggle('hidden', !!inputMode);
    $('#sensorBox').classList.toggle('hidden', inputMode !== 'sensor');
    $('#buttonBox').classList.toggle('hidden', inputMode !== 'buttons');
  }

  function renderFinal() {
    var mine = myTeam();
    var won = mine && S.winner === mine;
    $('#finalTitle').textContent = 'Team ' + S.winner + ' wins!' + (mine ? (won ? ' 🏆 That\u2019s you!' : '') : '');
    var a = S.A, b = S.B;
    $('#finalSub').textContent = 'Team A banked ' + a.banked + ' (' + a.drops + ' drops) · Team B banked ' + b.banked + ' (' + b.drops + ' drops).';
    var box = $('#finalTeams');
    box.innerHTML = '';
    S.players.slice().sort(function (x, y) { return (x.team || '').localeCompare(y.team || ''); }).forEach(function (p) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') }),
        el('span', { class: 'tiny', text: p.team ? ('Team ' + p.team) : '—' })
      ]));
    });
  }

  /* ------------------------------------------------------------------ */
  /* tilt input — sensor (tries iOS permission, falls back silently) or
     press-and-hold buttons. Whichever the player ends up on, both feed the
     exact same {t:'tilt', value} message, so the host's averaging logic
     never needs to know which one produced it. */
  function sendTilt(v) {
    var now = Date.now();
    v = Math.max(-1, Math.min(1, v));
    if (Math.abs(v - lastSentTilt) < 0.03 && now - lastSentAt < 400) return;
    lastSentTilt = v;
    lastSentAt = now;
    if (bus) bus.send({ t: 'tilt', from: me.id, value: v });
  }

  function onOrientation(ev) {
    if (typeof ev.gamma !== 'number') return;
    if (gammaZero === null) gammaZero = ev.gamma;
    var tilt = (ev.gamma - gammaZero) / 40;
    sendTilt(tilt);
  }

  function enableSensor() {
    var DOE = window.DeviceOrientationEvent;
    if (DOE && typeof DOE.requestPermission === 'function') {
      DOE.requestPermission().then(function (state) {
        if (state === 'granted') {
          inputMode = 'sensor'; gammaZero = null;
          window.addEventListener('deviceorientation', onOrientation);
          render();
        } else {
          MLT.toast("No motion access — here's the button controls instead.");
          enableButtons();
        }
      }).catch(function () { enableButtons(); });
    } else if ('ondeviceorientation' in window) {
      inputMode = 'sensor'; gammaZero = null;
      window.addEventListener('deviceorientation', onOrientation);
      render();
    } else {
      MLT.toast('No motion sensor on this device — here\u2019s the button controls instead.');
      enableButtons();
    }
  }
  function enableButtons() {
    inputMode = 'buttons';
    render();
  }

  function setHeld(dir) {
    heldDir = dir;
    sendTilt(dir);
  }

  /* ------------------------------------------------------------------ */
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) { $('#btnSfx').classList.toggle('off', !s.sfx); });
  $('#btnJoin').addEventListener('click', join);
  $('#name').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#name').focus(); });
  $('#btnEnableSensor').addEventListener('click', function () { A.ready(); enableSensor(); });
  $('#btnUseButtons').addEventListener('click', function () { A.ready(); enableButtons(); });

  function wireHold(btn, dir) {
    var el2 = $(btn);
    var down = function (e) { e.preventDefault(); setHeld(dir); };
    var up = function () { setHeld(0); };
    el2.addEventListener('pointerdown', down);
    el2.addEventListener('pointerup', up);
    el2.addEventListener('pointerleave', up);
    el2.addEventListener('pointercancel', up);
  }
  wireHold('#btnTiltLeft', -1);
  wireHold('#btnTiltRight', 1);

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
