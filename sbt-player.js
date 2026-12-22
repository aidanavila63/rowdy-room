(function () {
  var $ = MLT.$, el = MLT.el, show = MLT.show, avatar = MLT.avatar, A = MLT.audio;
  var slot = MLT.qs('me');
  var SAVE = 'sbt.me.v1' + (slot ? '.' + slot : '');

  var me = MLT.store(SAVE) || { id: MLT.uid(), name: '', code: '' };
  var bus = null;
  var S = null;
  var lastSeq = -1;
  var skew = 0;
  var helloTimer = null;
  var isPending = false;
  var leaving = false;

  var myRole = null;        /* { isSaboteur } */
  var myInside = null;      /* { roundIndex, correctIndex } — saboteur only */
  var myAnswer = null;      /* option index I locked in this round, or null */
  var answeredFor = null;   /* startedAt of the round I've already answered */
  var myVote = null;        /* target id I've voted this vote phase, or null */
  var votedFor = null;      /* startedAt of the vote I've already cast */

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
    MLT.Briefing.attach(bus, me, 'saboteur');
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
    S = null; lastSeq = -1; myRole = null; myInside = null; myAnswer = null; answeredFor = null; myVote = null; votedFor = null;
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
    if (m.t === 'role' && m.to === me.id) {
      myRole = { isSaboteur: !!m.isSaboteur };
      if (S) render();
      return;
    }
    if (m.t === 'inside' && m.to === me.id) {
      myInside = { roundIndex: m.roundIndex, correctIndex: m.correctIndex };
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
      if (answeredFor !== S.startedAt) { myAnswer = null; }
      if (votedFor !== S.startedAt) { myVote = null; }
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
    if (S.phase === 'lobby') btn('Start game', 'start', { primary: true, disabled: S.players.length < 3 });
    else if (S.phase === 'reveal' || S.phase === 'voteresult') btn('Next', 'next', { primary: true });
    else if (S.phase === 'final') btn('Run it back', 'again', { primary: true });
  }

  /* ------------------------------------------------------------------ */
  function render() {
    if (!S) return;
    renderHostBar();
    if (S.phase === 'lobby') { renderWait(); show('wait'); }
    else if (S.phase === 'final') { renderFinal(); show('final'); }
    else { renderTable(); show('table'); }
  }

  function renderWait() {
    var box = $('#waitPlayers');
    box.innerHTML = '';
    S.players.forEach(function (p, i) {
      box.appendChild(el('span', { class: 'chip' }, [
        avatar(p.name, i, null, p), el('span', { text: p.name + (p.id === me.id ? ' (you)' : '') })
      ]));
    });
    $('#waitMsg').textContent = S.players.length < 3 ? 'Waiting for more players…' : 'Waiting for the host to start…';
  }

  function haveFreshInside() {
    return myRole && myRole.isSaboteur && myInside && myInside.roundIndex === S.roundIndex;
  }

  function renderTable() {
    $('#roundProgress').textContent = 'Round ' + (S.roundIndex + 1) + ' / ' + S.roundCount;
    $('#scorePill').textContent = S.teamScore + ' / ' + S.quota + ' pts';
    $('#roleTag').textContent = myRole && myRole.isSaboteur ? '🗡️ You are the Saboteur' : '🙂 You are Crew';
    $('#roleTag').classList.toggle('saboteur', !!(myRole && myRole.isSaboteur));

    var isRound = S.phase === 'round' || S.phase === 'reveal';
    var isVote = S.phase === 'vote' || S.phase === 'voteresult';
    $('#questionBox').classList.toggle('hidden', !isRound);
    $('#voteBox').classList.toggle('hidden', !isVote);

    if (isRound) renderQuestion();
    if (isVote) renderVote();
  }

  function renderQuestion() {
    $('#questionText').textContent = S.question.q;
    var locked = answeredFor === S.startedAt;
    var insideHint = haveFreshInside() ? myInside.correctIndex : null;

    var optBox = $('#optionList');
    optBox.innerHTML = '';
    S.question.options.forEach(function (opt, i) {
      var isCorrectReveal = S.phase === 'reveal' && i === S.correctIndex;
      var isMine = locked && myAnswer === i;
      var isInsideTip = S.phase === 'round' && insideHint === i;
      var btn = el('button', {
        class: 'sbt-option' + (isCorrectReveal ? ' correct' : '') + (isMine ? ' mine' : '') + (isInsideTip ? ' inside' : ''),
        disabled: (locked || S.phase === 'reveal') ? 'true' : null
      }, [el('span', { text: opt })]);
      if (!locked && S.phase === 'round') {
        btn.addEventListener('click', function () {
          myAnswer = i; answeredFor = S.startedAt;
          bus.send({ t: 'answer', from: me.id, index: i });
          A.sfx('lockin');
          render();
        });
      }
      optBox.appendChild(btn);
    });

    $('#insideNote').classList.toggle('hidden', !(S.phase === 'round' && myRole && myRole.isSaboteur));
    if (myRole && myRole.isSaboteur) {
      $('#insideNote').textContent = haveFreshInside()
        ? 'Only you know: the real answer is highlighted. Blend in or throw it — your call.'
        : 'Getting your inside look…';
    }

    $('#answerWaitMsg').classList.toggle('hidden', !locked || S.phase === 'reveal');
    $('#answeredCount').textContent = S.answeredCount + ' / ' + S.players.length + ' answered';

    $('#revealLine').classList.toggle('hidden', S.phase !== 'reveal');
    if (S.phase === 'reveal') {
      $('#revealLine').textContent = S.correctCount + ' / ' + S.players.length + ' got it right — +' + S.correctCount + ' to the quota';
      A.sfx(S.correctCount >= Math.ceil(S.players.length * 0.6) ? 'winner' : 'reveal');
    }
  }

  function renderVote() {
    $('#voteIntro').textContent = myVote !== null && votedFor === S.startedAt
      ? 'Vote locked in. Waiting on the rest of the room…'
      : 'Who do you think is the Saboteur?';
    var box = $('#voteList');
    box.innerHTML = '';
    var locked = votedFor === S.startedAt;
    S.players.forEach(function (p, i) {
      if (p.id === me.id) return;
      var isMine = locked && myVote === p.id;
      var btn = el('button', {
        class: 'ghost sbt-votebtn' + (isMine ? ' mine' : ''),
        disabled: (locked || S.phase === 'voteresult') ? 'true' : null
      }, [avatar(p.name, i, null, p), el('span', { text: p.name })]);
      if (!locked && S.phase === 'vote') {
        btn.addEventListener('click', function () {
          myVote = p.id; votedFor = S.startedAt;
          bus.send({ t: 'vote', from: me.id, target: p.id });
          A.sfx('lockin');
          render();
        });
      }
      box.appendChild(btn);
    });
    $('#votedCount').textContent = S.votedCount + ' / ' + S.players.length + ' voted';
    $('#voteResultLine').classList.toggle('hidden', S.phase !== 'voteresult');
    if (S.phase === 'voteresult') {
      $('#voteResultLine').textContent = S.caught
        ? '🎉 The room voted out ' + S.topName + ' — and got it right!'
        : 'Most votes went to ' + S.topName + ' (' + S.topCount + ') — not enough to convict. The saboteur is still among you.';
    }
  }

  function renderFinal() {
    $('#finalTitle').textContent = S.copy.title;
    $('#finalSub').textContent = S.copy.blurb + ' Final score: ' + S.teamScore + ' / ' + S.quota + '. The saboteur was ' + S.saboteurName + '.';
    var box = $('#recap');
    box.innerHTML = '';
    (S.recap || []).forEach(function (r) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: r.q + ' — ' + r.correctText }),
        el('span', { class: 'tiny', text: r.correctCount + ' / ' + r.playerCount + ' right' })
      ]));
    });
    (S.voteLog || []).forEach(function (v) {
      box.appendChild(el('div', { class: 'qitem' }, [
        el('span', { text: 'Vote after round ' + v.afterRound + ': ' + v.topName + ' (' + v.topCount + ' votes)' }),
        el('span', { class: 'tiny', text: v.caught ? 'Caught!' : 'Not enough' })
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
