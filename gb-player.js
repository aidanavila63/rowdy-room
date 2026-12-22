(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'gb.me.v1' + (slot ? '.' + slot : '');
  var ACCENT = '#3dff9e';

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var myGuess = null;
  var seenRound = -1;
  var helloTimer = null, clockTimer = null;
  var confettied = false;
  var soundedRound = -1;

  var urlCode = (MLT.qs('r') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  $('#code').value = urlCode || me.code || '';
  $('#name').value = me.name || '';
  if (!me.name && MLT.qs('nm')) $('#name').value = MLT.qs('nm');
  if (MLT.qs('auto') === '1' && urlCode && $('#name').value) {
    setTimeout(join, 30);
  } else {
    /* Smooth the join flow: put the cursor straight into whichever field still
       needs the player's attention — a QR scan (code prefilled) jumps right to
       naming yourself, a cold visit (nothing prefilled) jumps right to the code. */
    setTimeout(function () {
      var f = $('#code').value ? $('#name') : $('#code');
      if (f && document.activeElement !== f) f.focus();
    }, 50);
  }

  document.documentElement.style.setProperty('--accent', ACCENT);

  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) return '—';
    var r = Math.round(n * 100) / 100;
    return (r % 1 === 0) ? String(r) : String(r.toFixed(2)).replace(/0+$/, '').replace(/\.$/, '');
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
    MLT.startHeartbeat(bus, function () { return me.id; }, 15000);
    MLT.watchHostLiveness(bus, { getPhase: function () { return S && S.phase; } });
    MLT.wireStatus(bus, $('#status'));
    bus.on(onMessage);
    MLT.Briefing.attach(bus, me, 'group-brain');
    bus.onStatus(function (s) { if (s === 'online') sayHello(); });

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

  /* ------------------------------------------------------------------ */
  function roomClosed() {
    clearInterval(helloTimer);
    clearInterval(clockTimer);
    if (bus) { bus.close(); bus = null; }
    S = null; lastSeq = -1; myGuess = null; seenRound = -1; soundedRound = -1;
    A.sfx('bye');
    $('#status').classList.add('hidden');
    $('#hostBar').classList.add('hidden');
    $('#hostBtns').dataset.sig = '';
    document.body.classList.remove('has-host');
    show('join');
    MLT.toast('The host opened a new room — ask for the new code');
  }

  var leaving = false;
  function onMessage(m) {
    if (MLT.handleAdvance(m, me.name)) return;
    if (MLT.handleLobbyPoll(m, function (v) { if (bus) bus.send(v); })) return;
    if (m.t === 'closed') { roomClosed(); return; }
    if (m.t === 'roomfull') {
      if (m.to === me.id) {
        clearInterval(helloTimer);
        if (bus) { bus.close(); bus = null; }
        MLT.toast('Room is full (10/10) — try another room');
        show('join');
      }
      return;
    }
    if (m.t !== 'state') return;
    if (typeof m.seq === 'number' && m.seq <= lastSeq) return;
    lastSeq = m.seq;
    if (typeof m.now === 'number') skew = m.now - Date.now();
    S = m.s;
    if (!leaving && !S.players.some(function (p) { return p.id === me.id; })) sayHello();
    render();
  }

  function playerIndex(id) {
    for (var i = 0; i < S.players.length; i++) if (S.players[i].id === id) return i;
    return -1;
  }
  function playerName(id) {
    var i = playerIndex(id);
    return i < 0 ? '—' : S.players[i].name;
  }

  /* ------------------------------------------------------------------ */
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
    var sig = S.phase + '|' + S.round + '|' + S.players.length + '|' + S.total;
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

    if (S.phase === 'lobby') {
      btn('Start game', 'start', { primary: true, disabled: S.players.length < 2 });
    } else if (S.phase === 'ask') {
      btn('−5s', 'timer-');
      btn('+5s', 'timer+');
      btn('Skip', 'skip');
      btn('Reveal', 'reveal', { primary: true });
    } else if (S.phase === 'reveal') {
      btn(S.round + 1 >= S.total ? 'Final standings' : 'Next question', 'next', { primary: true });
    } else if (S.phase === 'final') {
      btn('Play again', 'again', { primary: true });
    }
  }

  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'ask') { renderVote(); show('vote'); }
    else if (S.phase === 'reveal') { renderResult(); show('result'); }
    else if (S.phase === 'final') { renderDone(); show('done'); }
  }

  function renderWait() {
    clearInterval(clockTimer);
    confettied = false;
    var box = $('#waitPlayers');
    box.innerHTML = '';
    (S ? S.players : []).forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
      ]));
    });
    $('#waitMsg').textContent = (S && S.players.length < 2)
      ? 'Waiting for more players…'
      : 'Waiting for the host to start…';
  }

  function renderVote() {
    if (seenRound !== S.round) { myGuess = null; seenRound = S.round; $('#gbGuess').value = ''; }
    $('#vBanner').textContent = 'Q' + (S.round + 1) + '/' + S.total;
    $('#vText').textContent = S.q;
    $('#vUnit').textContent = S.unit ? 'Answer in ' + S.unit : '';

    /* "Have I already locked in?" has to be re-derived from server truth
       (S.voted) too — myGuess resets to null on a page refresh mid-round,
       which would otherwise show the fresh empty-input view for a round
       we've already answered, and risk a different, unintended guess
       silently overwriting the real one. We can't recover the exact value
       we guessed (the state never leaks it mid-round), so on a blind
       server-truth-only lock we show "locked in" but keep the field
       disabled instead of guessing at a number to redisplay. */
    var serverLocked = (S.voted || []).indexOf(me.id) >= 0;
    var lockedAtAll = myGuess !== null || serverLocked;
    var voted = (S.voted || []).length;
    var locked = $('#gbLocked');
    if (lockedAtAll) {
      locked.classList.remove('hidden');
      locked.textContent = (myGuess !== null
        ? 'Locked in: ' + fmt(myGuess) + (S.unit ? ' ' + S.unit : '')
        : 'Locked in') + ' · ' + voted + '/' + S.players.length + ' locked in';
      $('#vHint').textContent = myGuess !== null
        ? 'You can still change your guess until the reveal.'
        : 'Already locked in — waiting on others.';
      $('#gbGuess').disabled = myGuess === null;
    } else {
      locked.classList.add('hidden');
      $('#vHint').textContent = 'Type a number and lock it in. ' + voted + '/' + S.players.length + ' locked in.';
      $('#gbGuess').disabled = false;
    }

    runClock();
  }

  function submitGuess() {
    var raw = $('#gbGuess').value;
    var val = parseFloat(raw);
    if (raw === '' || !isFinite(val)) { MLT.toast('Enter a number first'); return; }
    myGuess = val;
    A.sfx('pick');
    bus.send({ t: 'vote', from: me.id, round: S.round, pick: val }, 'vote');
    renderVote();
  }

  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#vClock');
    if (!S.endsAt) { clock.textContent = ''; clock.classList.remove('urgent'); $('#vFill').style.width = '100%'; return; }
    var endsAt = S.endsAt;
    var total = Math.max(1, (S.secs ? S.secs * 1000 : endsAt - (Date.now() + skew)));
    function tick() {
      var left = endsAt - (Date.now() + skew);
      if (left <= 0) {
        clearInterval(clockTimer);
        clock.textContent = '0';
        clock.classList.remove('urgent');
        $('#vFill').style.width = '0%';
        return;
      }
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5200);
      $('#vFill').style.width = Math.min(100, (left / total) * 100) + '%';
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function renderResult() {
    clearInterval(clockTimer);
    if (soundedRound !== S.round) { soundedRound = S.round; A.sfx('reveal'); }
    $('#rBanner').textContent = 'Q' + (S.round + 1) + '/' + S.total;
    $('#rqText').textContent = S.q;

    var votes = S.votes || {};
    $('#rAnswer').textContent = fmt(S.answer) + (S.unit ? ' ' + S.unit : '');
    $('#rCrowd').textContent = S.crowdAvg === null || S.crowdAvg === undefined ? '—' : fmt(S.crowdAvg) + (S.unit ? ' ' + S.unit : '');

    var mine = votes[me.id];
    var outcome = $('#myOutcome');
    if (mine !== undefined) {
      var sc = MLT.gbScore(mine, S.answer);
      outcome.classList.remove('hidden');
      outcome.style.color = sc >= 60 ? '#3dff9e' : sc >= 25 ? '#ffd23f' : '#ff2d95';
      outcome.style.background = sc >= 60 ? 'rgba(61,255,158,0.1)' : sc >= 25 ? 'rgba(255,210,63,0.1)' : 'rgba(255,45,149,0.1)';
      outcome.textContent = sc + ' / 100 — you guessed ' + fmt(mine) + (S.unit ? ' ' + S.unit : '');
    } else {
      outcome.classList.add('hidden');
    }

    var bars = $('#rBars');
    bars.innerHTML = '';
    var rows = S.players.map(function (p, i) {
      return { p: p, i: i, guess: votes[p.id], score: votes[p.id] !== undefined ? MLT.gbScore(votes[p.id], S.answer) : null };
    }).filter(function (r) { return r.guess !== undefined; })
      .sort(function (a, b) { return b.score - a.score; });
    rows.forEach(function (r) {
      var col = MLT.colorFor(r.i);
      var fill = el('i', { style: 'background:' + col + ';color:' + col });
      var cell = el('div', {}, [el('div', { class: 'track' }, [fill])]);
      if (S.showVoters) cell.appendChild(el('div', { class: 'voters', text: 'guessed ' + fmt(r.guess) + (S.unit ? ' ' + S.unit : '') }));
      var num = el('div', { class: 'n', text: '0' });
      bars.appendChild(el('div', { class: 'bar' }, [
        el('div', { class: 'who' }, [avatar(r.p.name, r.i), el('span', { text: r.p.name + (r.p.id === me.id ? ' (you)' : '') })]),
        cell, num
      ]));
      setTimeout(function () { MLT.countUp(num, r.score, 700); fill.style.width = r.score + '%'; }, 60);
    });

    $('#rWait').textContent = 'Q' + (S.round + 1) + ' / ' + S.total + ' · waiting for the host…';
  }

  function renderDone() {
    clearInterval(clockTimer);
    var sorted = S.players.slice().sort(function (a, b) { return b.pts - a.pts; });

    var node = $('#podium');
    node.innerHTML = '';
    var heights = [150, 110, 84];
    [1, 0, 2].forEach(function (rank) {
      var p = sorted[rank];
      var slotEl = el('div', { class: 'plinth' });
      if (!p) { node.appendChild(slotEl); return; }
      var idx = playerIndex(p.id);
      var col = MLT.colorFor(idx);
      slotEl.appendChild(el('div', { class: 'head' }, [
        avatar(p.name, idx),
        el('div', { class: 'nm', text: p.name + (p.id === me.id ? ' (you)' : '') }),
        el('div', { class: 'sc', text: p.pts + ' pts' })
      ]));
      var bar = el('div', { class: 'col', style: 'color:' + col }, [el('div', { class: 'rk', text: String(rank + 1) })]);
      slotEl.appendChild(bar);
      node.appendChild(slotEl);
      setTimeout(function () { bar.style.height = heights[rank] + 'px'; }, 120 + rank * 160);
    });

    var lb = $('#lb');
    lb.innerHTML = '';
    sorted.slice(3).forEach(function (p, i) {
      lb.appendChild(el('div', { class: 'lbrow' }, [
        el('div', { class: 'rank', text: String(i + 4) }),
        el('div', { class: 'name' }, [avatar(p.name, playerIndex(p.id)), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })]),
        el('div', { class: 'pts', text: p.pts + ' pts' })
      ]));
    });

    var box = $('#awards');
    box.innerHTML = '';
    (S.awards || []).forEach(function (aw) {
      var idx = playerIndex(aw.p);
      box.appendChild(el('div', { class: 'award', style: '--ac:' + aw.c }, [
        el('div', { class: 't', text: aw.t }),
        el('div', { class: 'w' }, [avatar(playerName(aw.p), idx), el('span', { text: playerName(aw.p) })]),
        el('div', { class: 'd', text: aw.d })
      ]));
    });

    if (!confettied) {
      confettied = true;
      A.sfx('gameover');
      MLT.confetti(sorted.slice(0, 3).map(function (p) { return MLT.colorFor(playerIndex(p.id)); }));
    }
  }

  /* ------------------------------------------------------------------ */
  $('#btnSfx').addEventListener('click', function () {
    A.ready(); A.toggleSfx(); if (A.state.sfx) A.sfx('blip');
  });
  A.onChange(function (s) { $('#btnSfx').classList.toggle('off', !s.sfx); });
  $('#btnJoin').addEventListener('click', join);
  $('#name').addEventListener('keydown', function (e) { if (e.key === 'Enter') join(); });
  $('#code').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('#name').focus(); });
  $('#btnGuess').addEventListener('click', submitGuess);
  $('#gbGuess').addEventListener('keydown', function (e) { if (e.key === 'Enter') submitGuess(); });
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
