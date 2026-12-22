(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'alibi.me.v1' + (slot ? '.' + slot : '');
  var ACCENT = '#ff2d95';

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var myQuestion = '';
  var askedRound = -1;
  var myVote = null;
  var votedRound = -1;
  var helloTimer = null, clockTimer = null;
  var confettied = false;
  var soundedRound = -1;

  var mySecretCrime = null, mySuspectRound = -1;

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

  document.documentElement.style.setProperty('--accent', ACCENT);

  function isSuspect() { return !!S && mySuspectRound === S.round; }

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
    MLT.Briefing.attach(bus, me, 'alibi');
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
    S = null; lastSeq = -1; myQuestion = ''; askedRound = -1; myVote = null; votedRound = -1; soundedRound = -1;
    mySecretCrime = null; mySuspectRound = -1;
    $('#status').classList.add('hidden');
    $('#hostBar').classList.add('hidden');
    $('#hostBtns').dataset.sig = '';
    document.body.classList.remove('has-host');
    A.sfx('bye');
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
    if (m.t === 'secret') {
      if (m.to === me.id) { mySecretCrime = m.crime; mySuspectRound = m.round; render(); }
      return;
    }
    if (m.t === 'selfvote') {
      if (m.to === me.id) {
        myVote = null;
        MLT.toast("You can't vote for yourself — pick someone else");
        if (S) renderVote();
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
    var sig = S.phase + '|' + (S.round || 0) + '|' + S.players.length + '|' + S.total;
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
      btn('Start game', 'start', { primary: true, disabled: S.players.length < 3 });
    } else if (S.phase === 'ask') {
      btn('−5s', 'timer-');
      btn('+5s', 'timer+');
      btn('Lock questions', 'lock', { primary: true });
      btn('Skip', 'skip');
    } else if (S.phase === 'grill') {
      btn('Force vote', 'forceVote', { primary: true });
    } else if (S.phase === 'vote') {
      btn('Reveal now', 'reveal', { primary: true });
    } else if (S.phase === 'reveal') {
      btn(S.round + 1 >= S.total ? 'Final standings' : 'Next round', 'next', { primary: true });
    } else if (S.phase === 'final') {
      btn('Play again', 'again', { primary: true });
    }
  }

  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'ask') { renderAsk(); show('ask'); }
    else if (S.phase === 'grill') { renderGrill(); show('grill'); }
    else if (S.phase === 'vote') { renderVote(); show('vote'); }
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
    $('#waitMsg').textContent = S.players.length < 3
      ? 'Waiting for more players… need at least 3.'
      : 'Waiting for the host to start…';
  }

  function renderAsk() {
    if (askedRound !== S.round) { myQuestion = ''; askedRound = -1; }
    var suspect = isSuspect();
    $('#askBanner').textContent = 'Round ' + (S.round + 1) + ' / ' + S.total;
    $('#askCrimeText').textContent = S.vagueCrime;
    $('#askSuspectBox').classList.toggle('hidden', !suspect);
    $('#askQuestionBox').classList.toggle('hidden', suspect);

    if (suspect) {
      runClock();
      var n = (S.questions || []).length;
      $('#askSuspectCount').textContent = n + (n === 1 ? ' question has' : ' questions have') + ' come in so far — get ready to answer them.';
    } else {
      var localSent = askedRound === S.round;
      var serverSent = (S.questions || []).some(function (q) { return q.from === me.id; });
      var sent = localSent || serverSent;
      $('#questionInput').disabled = serverSent && !localSent;
      $('#btnSendQuestion').disabled = serverSent && !localSent;
      if (localSent && document.activeElement !== $('#questionInput')) $('#questionInput').value = myQuestion;
      var count = (S.questions || []).length;
      $('#askHint').textContent = sent
        ? (localSent ? 'Sent — you can still change it. ' : 'Already asked — waiting on others. ') + count + '/' + (S.players.length - 1) + ' questions in.'
        : 'Write one question for whoever did it. ' + count + '/' + (S.players.length - 1) + ' questions in.';
      runClock();
    }

    var box = $('#askPlayers');
    box.innerHTML = '';
    S.players.forEach(function (p, i) {
      var asked = (S.questions || []).some(function (q) { return q.from === p.id; });
      box.appendChild(el('span', { class: 'chip' + (asked ? ' voted' : '') }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
      ]));
    });
  }

  function sendQuestion() {
    var text = ($('#questionInput').value || '').trim().slice(0, 80);
    if (text.length < 3) { MLT.toast('Write a real question — at least a few characters'); return; }
    myQuestion = text;
    askedRound = S.round;
    A.sfx('pick');
    bus.send({ t: 'question', from: me.id, round: S.round, text: text });
    renderAsk();
    MLT.toast('Sent — you can still change it before questions lock');
  }

  function runClock() {
    clearInterval(clockTimer);
    var clock = $('#askClock');
    if (!clock) return;
    if (!S.endsAt) { clock.textContent = ''; clock.classList.remove('urgent'); $('#askFill').style.width = '100%'; return; }
    var endsAt = S.endsAt;
    var total = Math.max(1, (S.secs ? S.secs * 1000 : endsAt - (Date.now() + skew)));
    function tick() {
      var left = endsAt - (Date.now() + skew);
      if (left <= 0) {
        clearInterval(clockTimer);
        clock.textContent = '0';
        clock.classList.remove('urgent');
        $('#askFill').style.width = '0%';
        return;
      }
      clock.textContent = Math.ceil(left / 1000);
      clock.classList.toggle('urgent', left <= 5200);
      $('#askFill').style.width = Math.min(100, (left / total) * 100) + '%';
    }
    tick();
    clockTimer = setInterval(tick, 200);
  }

  function renderGrill() {
    clearInterval(clockTimer);
    var suspect = isSuspect();
    $('#grillBanner').textContent = 'Round ' + (S.round + 1) + ' / ' + S.total;
    $('#grillCrimeText').textContent = S.vagueCrime;
    $('#grillSuspectBox').classList.toggle('hidden', !suspect);
    $('#grillWatchBox').classList.toggle('hidden', suspect);

    if (suspect) {
      $('#grillSecretText').textContent = mySecretCrime || '—';
      var box = $('#grillAnswerList');
      var sig = S.round + '|' + (S.questions || []).map(function (q) { return q.id; }).join(',');
      if (box.dataset.sig !== sig) {
        box.dataset.sig = sig;
        box.innerHTML = '';
        (S.questions || []).forEach(function (q) {
          var answered = !!(S.answers || {})[q.id];
          var input = el('input', { type: 'text', maxlength: '140', autocomplete: 'off', placeholder: 'Your answer…', value: answered ? (S.answers[q.id]) : '' });
          input.disabled = answered;
          var btn = el('button', { class: 'ghost mini', text: answered ? 'Sent' : 'Send' });
          btn.disabled = answered;
          btn.addEventListener('click', function () {
            var text = (input.value || '').trim().slice(0, 140);
            if (text.length < 1) { MLT.toast('Type an answer first'); return; }
            A.sfx('pick');
            bus.send({ t: 'answer', from: me.id, round: S.round, qid: q.id, text: text });
            input.disabled = true; btn.disabled = true; btn.textContent = 'Sent';
          });
          box.appendChild(el('div', { class: 'alibi-qa' }, [
            el('div', { class: 'alibi-q', text: q.text }),
            el('div', { class: 'row tight' }, [input, btn])
          ]));
        });
      }
      var n = Object.keys(S.answers || {}).length;
      $('#grillSuspectHint').textContent = n + ' / ' + (S.questions || []).length + ' answered.';
    } else {
      var watch = $('#grillWatchList');
      watch.innerHTML = '';
      (S.questions || []).forEach(function (q, i) {
        var answered = (S.answers || {})[q.id];
        watch.appendChild(el('div', { class: 'alibi-qa' + (answered ? ' answered' : '') }, [
          el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text }),
          el('div', { class: 'alibi-a', text: answered || 'Waiting on the suspect…' })
        ]));
      });
    }
  }

  function renderVote() {
    if (votedRound !== S.round) { myVote = null; votedRound = -1; }
    var localVoted = votedRound === S.round;
    var serverVoted = (S.voted || []).indexOf(me.id) >= 0;
    var votedAtAll = localVoted || serverVoted;
    $('#voteBanner').textContent = 'Round ' + (S.round + 1) + ' / ' + S.total;
    $('#voteCrimeText').textContent = S.vagueCrime;

    var recap = $('#voteRecap');
    recap.innerHTML = '';
    (S.questions || []).forEach(function (q, i) {
      recap.appendChild(el('div', { class: 'alibi-qa answered' }, [
        el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text }),
        el('div', { class: 'alibi-a', text: (S.answers || {})[q.id] || '—' })
      ]));
    });

    var grid = $('#voteGrid');
    var others = S.players.filter(function (p) { return p.id !== me.id; });
    var sig = S.round + '|' + others.map(function (p) { return p.id; }).join(',');
    if (grid.dataset.sig !== sig) {
      grid.dataset.sig = sig;
      grid.innerHTML = '';
      others.forEach(function (p, i) {
        grid.appendChild(el('button', {
          class: 'fb-choice', 'data-pid': p.id, 'aria-pressed': 'false',
          onclick: function () { castVote(p.id); }
        }, [avatar(p.name, playerIndex(p.id), null, p), el('span', { text: p.name })]));
      });
    }
    var lockedBlind = serverVoted && !localVoted;
    MLT.$$('#voteGrid .fb-choice').forEach(function (b) {
      var picked = myVote === b.getAttribute('data-pid');
      b.setAttribute('aria-pressed', picked ? 'true' : 'false');
      b.classList.toggle('dimmed', votedAtAll && !picked);
      b.disabled = lockedBlind;
    });

    var voted = (S.voted || []).length;
    $('#voteHint').textContent = votedAtAll
      ? (localVoted ? 'Locked in · ' + voted + '/' + S.players.length + ' voted — you can still change it.'
        : 'Already voted · ' + voted + '/' + S.players.length + ' voted.')
      : 'Who do you think did it? ' + voted + '/' + S.players.length + ' voted.';
  }

  function castVote(id) {
    if (!S || S.phase !== 'vote') return;
    if (id === me.id) return;
    myVote = id;
    votedRound = S.round;
    A.sfx('pick');
    bus.send({ t: 'vote', from: me.id, round: S.round, pick: id }, 'vote');
    renderVote();
  }

  function renderResult() {
    clearInterval(clockTimer);
    if (soundedRound !== S.round) { soundedRound = S.round; A.sfx('reveal'); }
    $('#rCrimeText').textContent = S.crime ? S.crime.secret : '—';
    $('#rSuspectName').textContent = playerName(S.suspectId);

    var qa = $('#rQA');
    qa.innerHTML = '';
    (S.questions || []).forEach(function (q, i) {
      qa.appendChild(el('div', { class: 'alibi-qa answered' }, [
        el('div', { class: 'alibi-q', text: (i + 1) + '. ' + q.text + ' — ' + playerName(q.from) }),
        el('div', { class: 'alibi-a', text: (S.answers || {})[q.id] || '—' })
      ]));
    });

    var box = $('#rVotes');
    box.innerHTML = '';
    var votes = S.votes || {};
    Object.keys(votes).forEach(function (voter) {
      var pick = votes[voter];
      var correct = pick === S.suspectId;
      box.appendChild(el('div', { class: 'alibi-voterow' + (correct ? ' right' : '') }, [
        el('span', { text: playerName(voter) + (voter === me.id ? ' (you)' : '') }),
        el('span', { class: 'tiny', text: '→ ' + playerName(pick) }),
        el('span', { class: 'tag', style: 'color:' + (correct ? '#3dff9e' : '#ff2d95'), text: correct ? 'caught them' : 'fooled' })
      ]));
    });

    $('#rSummary').textContent = (S.totalVoters || 0) === 0
      ? 'Nobody voted this round.'
      : (S.correctVoters || []).length + ' of ' + S.totalVoters + ' caught ' + playerName(S.suspectId);
    $('#rWait').textContent = 'Round ' + (S.round + 1) + ' / ' + S.total + ' · waiting for the host…';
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
        el('div', { class: 'sc', text: p.pts + (p.pts === 1 ? ' point' : ' points') })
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
        el('div', { class: 'name' }, [
          avatar(p.name, playerIndex(p.id)),
          el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
        ]),
        el('div', { class: 'pts', text: p.pts + (p.pts === 1 ? ' pt' : ' pts') })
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
  $('#btnSendQuestion').addEventListener('click', sendQuestion);
  $('#questionInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendQuestion(); });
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
