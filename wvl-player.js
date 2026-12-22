(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'wvl.me.v1' + (slot ? '.' + slot : '');

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var helloTimer = null;
  var isPending = false;
  var leaving = false;

  var myTarget = null;   /* { target, pair, startedAt } — sent only to the psychic */
  var myLocked = false;  /* have I locked in my read on the shared needle this round? */
  var clueSentFor = null; /* startedAt of the round whose clue I already sent, to disable double-send */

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
    MLT.Briefing.attach(bus, me, 'wavelength');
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
    S = null; lastSeq = -1; myTarget = null; myLocked = false; clueSentFor = null;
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
    if (m.t === 'target' && m.to === me.id) {
      myTarget = { target: m.target, pair: m.pair };
      if (S) render();
      return;
    }
    if (m.t !== 'state') return;
    if (typeof m.seq === 'number' && m.seq <= lastSeq) return;
    lastSeq = m.seq;
    if (typeof m.now === 'number') skew = m.now - Date.now();
    var prevStartedAt = S && S.startedAt;
    S = m.s;
    if (S.startedAt && S.startedAt !== prevStartedAt) {
      myLocked = false;
      clueSentFor = null;
      if (!(myTarget && S.psychicId === me.id)) myTarget = null;
    }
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
    else if (S.phase === 'reveal') btn('Next round', 'next', { primary: true });
  }

  /* ------------------------------------------------------------------ */
  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'round' || S.phase === 'reveal') { renderRound(); show('round'); }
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

  function renderRound() {
    $('#roundProgress').textContent = 'Round ' + (S.roundIndex + 1) + ' / ' + S.roundCount;
    $('#scorePill').textContent = S.totalPts + ' / ' + S.maxPts + ' pts';
    $('#pairLeft').textContent = S.pair[0];
    $('#pairRight').textContent = S.pair[1];

    var amPsychic = S.psychicId === me.id;
    var haveMyTarget = amPsychic && myTarget && myTarget.pair && myTarget.pair[0] === S.pair[0];

    $('#dialFill').style.left = S.landed + '%';
    if (S.phase === 'reveal') {
      $('#targetMark').classList.remove('hidden');
      $('#targetMark').style.left = S.target + '%';
    } else if (haveMyTarget) {
      $('#targetMark').classList.remove('hidden');
      $('#targetMark').style.left = myTarget.target + '%';
    } else {
      $('#targetMark').classList.add('hidden');
    }

    var clueOut = !!S.clue;
    $('#liveClue').classList.toggle('hidden', !clueOut);
    if (clueOut) $('#liveClue').textContent = '“' + S.clue + '”';
    $('#waitingForClue').classList.toggle('hidden', clueOut || amPsychic);

    $('#psychicPanel').classList.toggle('hidden', !amPsychic);
    $('#guesserPanel').classList.toggle('hidden', amPsychic || !clueOut || S.phase === 'reveal');
    $('#revealBox').classList.toggle('hidden', S.phase !== 'reveal');

    if (amPsychic && clueOut) {
      $('#psychicPanel').classList.remove('hidden');
      $('#clueInput').classList.add('hidden');
      $('#btnSendClue').classList.add('hidden');
      $('#psychicWaitMsg').classList.remove('hidden');
    } else if (amPsychic) {
      $('#clueInput').classList.remove('hidden');
      $('#btnSendClue').classList.remove('hidden');
      $('#psychicWaitMsg').classList.add('hidden');
    }

    if (!amPsychic && clueOut) {
      $('#btnNudgeDown').textContent = '← ' + S.pair[0];
      $('#btnNudgeUp').textContent = S.pair[1] + ' →';
      $('#myPos').textContent = S.landed;
      $('#btnNudgeDown').disabled = myLocked;
      $('#btnNudgeUp').disabled = myLocked;
      $('#btnLockIn').disabled = myLocked;
      $('#btnLockIn').textContent = myLocked ? 'Locked in ✓' : 'Lock it in';
      $('#lockStatus').textContent = myLocked
        ? 'Locked in — waiting on ' + Math.max(0, (S.eligibleCount || 0) - (S.lockedCount || 0)) + ' more'
        : (S.lockedCount || 0) + ' / ' + (S.eligibleCount || 0) + ' locked in';
    }

    if (S.phase === 'reveal') {
      $('#revealZone').textContent = S.zone.label + ' — +' + S.zone.pts + ' pt' + (S.zone.pts === 1 ? '' : 's');
      if (S.zone.pts >= 3) A.sfx('winner'); else if (S.zone.pts >= 1) A.sfx('reveal'); else A.sfx('buzz');
    }
  }

  function sendClue() {
    if (!bus || !S || S.psychicId !== me.id) return;
    var text = ($('#clueInput').value || '').trim().slice(0, 80);
    if (!text) { MLT.toast('Write one line pointing toward the target'); return; }
    if (clueSentFor === S.startedAt) return;
    clueSentFor = S.startedAt;
    bus.send({ t: 'clue', from: me.id, text: text });
    A.sfx('lockin');
  }

  function nudge(dir) {
    if (!bus || !S || S.psychicId === me.id || !S.clue || myLocked) return;
    var cur = typeof S.landed === 'number' ? S.landed : 50;
    var next = Math.max(0, Math.min(100, cur + dir * 2));
    $('#dialFill').style.left = next + '%'; /* optimistic local feedback before the shared broadcast lands */
    $('#myPos').textContent = next;
    A.sfx('tick');
    bus.send({ t: 'nudge', from: me.id, dir: dir });
  }

  function lockIn() {
    if (!bus || !S || S.psychicId === me.id || !S.clue || myLocked) return;
    myLocked = true;
    A.sfx('lockin');
    render();
    bus.send({ t: 'lock', from: me.id });
  }

  var RATING_FALLBACK = { label: '—', blurb: '' };
  function renderFinal() {
    var rating = S.rating || RATING_FALLBACK;
    $('#finalTitle').textContent = rating.label;
    $('#finalSub').textContent = rating.blurb;
    var box = $('#recap');
    box.innerHTML = '';
    (S.recap || []).forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: r.pair[0] + ' ↔ ' + r.pair[1] + ' · "' + r.clue + '"' }),
        el('span', { class: 'tiny', text: r.zoneLabel + ' · +' + r.pts })
      ]));
    });
  }

  /* ------------------------------------------------------------------ */
  $('#btnSfx').addEventListener('click', function () { A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip'); });
  A.onChange(function (s) { $('#btnSfx').classList.toggle('off', !s.sfx); });
  $('#btnJoin').addEventListener('click', join);
  $('#name').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#name').focus(); });
  $('#btnSendClue').addEventListener('click', sendClue);
  $('#clueInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendClue(); });
  $('#btnNudgeDown').addEventListener('click', function () { nudge(-1); });
  $('#btnNudgeUp').addEventListener('click', function () { nudge(1); });
  $('#btnLockIn').addEventListener('click', lockIn);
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
