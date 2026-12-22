(function (global) {
  var COLORS = ['var(--c0)', 'var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)', 'var(--c7)'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') n.className = attrs[k];
      else if (k === 'text') n.textContent = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  function colorFor(idx) { return COLORS[idx % COLORS.length]; }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    var s = (parts[0] || '?')[0] + (parts[1] ? parts[1][0] : '');
    return s.toUpperCase();
  }

  /* `p` is an optional player-like object carrying a self-chosen
     { emoji, color } (see the avatar picker below) — when present it wins
     over the auto-assigned index color and initials, so a player looks the
     same everywhere their name is rendered. */
  function avatar(name, idx, cls, p) {
    var emoji = p && p.emoji;
    var c = (p && p.color) || colorFor(idx);
    return el('i', {
      class: 'av ' + (cls || '') + (emoji ? ' av-emoji' : ''),
      style: 'background:' + c + ';box-shadow:0 0 12px ' + c,
      text: emoji || initials(name)
    });
  }

  /* ------------------------------------------------------------------ */
  /* player avatar/color customization — picked once at join, remembered  */
  /* across every game and every lobby (it's a look, not a per-game       */
  /* identity), and carried to the host in the 'hello' message            */
  /* ------------------------------------------------------------------ */
  var EMOJIS = ['😀', '😎', '🤠', '🥳', '👻', '🤖', '🐶', '🐱', '🦄', '🐸',
    '🦊', '🐼', '🐵', '🍕', '🍩', '⚡', '🔥', '🌈', '🎲', '🎮', '🚀', '🌟', '💀', '👑'];

  function avatarPref() {
    var v = store('mlt.avatarpref.v1');
    return (v && (v.emoji || v.color)) ? v : { emoji: '', color: '' };
  }
  function setAvatarPref(p) { store('mlt.avatarpref.v1', p); }

  /* Injects a "pick a look" block right after the room name field on a
     join screen — every game's join page has the same #name/#code markup,
     so this one function covers all twelve without touching their HTML. */
  function mountAvatarPicker(nameFieldId) {
    if (document.getElementById('mltAvatarPicker')) return;
    var input = document.getElementById(nameFieldId || 'name');
    if (!input) return;
    var wrapDiv = input.parentNode;
    if (!wrapDiv || !wrapDiv.parentNode) return;
    var pref = avatarPref();

    var previewHolder = el('span', { class: 'av-preview-holder' });
    function renderPreview() {
      previewHolder.innerHTML = '';
      previewHolder.appendChild(avatar('?', 0, 'lg', pref));
    }

    var emojiRow = el('div', { class: 'avatar-emoji-grid' });
    EMOJIS.forEach(function (e) {
      var b = el('button', {
        type: 'button', class: 'ghost mini avatar-opt' + (pref.emoji === e ? ' picked' : ''), text: e
      });
      b.addEventListener('click', function () {
        pref.emoji = (pref.emoji === e) ? '' : e;
        setAvatarPref(pref);
        $$('.avatar-opt', emojiRow).forEach(function (x) { x.classList.remove('picked'); });
        if (pref.emoji) b.classList.add('picked');
        renderPreview();
      });
      emojiRow.appendChild(b);
    });

    var colorRow = el('div', { class: 'avatar-color-row' });
    COLORS.forEach(function (c) {
      var sw = el('button', {
        type: 'button', class: 'avatar-swatch' + (pref.color === c ? ' picked' : ''), style: 'background:' + c,
        'aria-label': 'Pick this color'
      });
      sw.addEventListener('click', function () {
        pref.color = (pref.color === c) ? '' : c;
        setAvatarPref(pref);
        $$('.avatar-swatch', colorRow).forEach(function (x) { x.classList.remove('picked'); });
        if (pref.color) sw.classList.add('picked');
        renderPreview();
      });
      colorRow.appendChild(sw);
    });

    renderPreview();
    var box = el('div', { class: 'avatar-picker', id: 'mltAvatarPicker' }, [
      el('label', { class: 'field', text: 'Pick a look (optional)' }),
      el('div', { class: 'row avatar-picker-row' }, [
        previewHolder,
        el('div', { class: 'stack tight grow' }, [emojiRow, colorRow])
      ])
    ]);
    wrapDiv.parentNode.insertBefore(box, wrapDiv.nextSibling);
  }

  /* ------------------------------------------------------------------ */
  /* alternate accent palettes — a purely cosmetic, app-wide "vibe" swap  */
  /* on top of the neon default; layered underneath (not instead of) the */
  /* per-question-pack accent color a game already sets during rounds    */
  /* ------------------------------------------------------------------ */
  var PALETTES = [
    { id: 'neon', name: '⚡ Neon', accent: '#22e6ff', cyan: '#22e6ff', magenta: '#ff2d95', lime: '#b6ff3b', gold: '#ffd23f', violet: '#9d6bff',
      c: ['#ff3b5c', '#22e6ff', '#ffd23f', '#3dff9e', '#9d6bff', '#ff2d95', '#2bffe0', '#ff8a3d'] },
    { id: 'sunset', name: '🌇 Sunset', accent: '#ff8a3d', cyan: '#ff8a3d', magenta: '#ff3b5c', lime: '#ffd23f', gold: '#ffb347', violet: '#ff5da2',
      c: ['#ff5da2', '#ff8a3d', '#ffd23f', '#ff3b5c', '#ffb347', '#ff2d95', '#ffcf5c', '#ff6f3c'] },
    { id: 'forest', name: '🌲 Forest', accent: '#3dff9e', cyan: '#3dff9e', magenta: '#ffd23f', lime: '#b6ff3b', gold: '#e0c341', violet: '#5ad1a4',
      c: ['#3dff9e', '#b6ff3b', '#5ad1a4', '#e0c341', '#2bd48a', '#94e36a', '#1fb787', '#c8e05a'] },
    { id: 'candy', name: '🍬 Candy', accent: '#ff8bd6', cyan: '#8bd8ff', magenta: '#ff8bd6', lime: '#c9ff8b', gold: '#ffe08b', violet: '#c88bff',
      c: ['#ff8bd6', '#8bd8ff', '#c88bff', '#ffe08b', '#c9ff8b', '#ff9ecf', '#8bffe6', '#ffb0e6'] },
    { id: 'mono', name: '🌙 Midnight', accent: '#9fb4d8', cyan: '#9fb4d8', magenta: '#c7d2e8', lime: '#7d93bd', gold: '#e7ecf7', violet: '#aebde0',
      c: ['#9fb4d8', '#c7d2e8', '#7d93bd', '#e7ecf7', '#aebde0', '#8fa3c9', '#d6dff2', '#6d84b0'] }
  ];

  function paletteInfo(id) {
    for (var i = 0; i < PALETTES.length; i++) if (PALETTES[i].id === id) return PALETTES[i];
    return PALETTES[0];
  }
  function themePref() { return store('mlt.theme.v1') || 'neon'; }
  function applyTheme(id) {
    var p = paletteInfo(id);
    var r = document.documentElement.style;
    r.setProperty('--cyan', p.cyan);
    r.setProperty('--magenta', p.magenta);
    r.setProperty('--lime', p.lime);
    r.setProperty('--gold', p.gold);
    r.setProperty('--violet', p.violet);
    r.setProperty('--accent', p.accent);
    p.c.forEach(function (col, i) { r.setProperty('--c' + i, col); });
  }
  function setThemePref(id) { store('mlt.theme.v1', id); applyTheme(id); }

  /* Mounts next to the existing Music/Sound buttons wherever they are —
     every presenter and player page (and the hub) shares that same
     .brandline strip, so this needs no per-page markup either. */
  function mountThemeToggle() {
    if (document.getElementById('mltThemeBtn')) return;
    var bar = $('.brandline');
    if (!bar) return;
    var anchor = document.getElementById('btnMusic') || document.getElementById('btnSfx') || null;
    var btn = el('button', { class: 'ghost mini', id: 'mltThemeBtn', type: 'button', title: 'Color theme', text: '🎨 Theme' });
    var pop = el('div', { class: 'theme-pop hidden', id: 'mltThemePop' });
    PALETTES.forEach(function (p) {
      var b = el('button', {
        type: 'button', class: 'ghost mini theme-opt' + (themePref() === p.id ? ' picked' : ''), text: p.name
      });
      b.addEventListener('click', function () {
        setThemePref(p.id);
        $$('.theme-opt', pop).forEach(function (x) { x.classList.remove('picked'); });
        b.classList.add('picked');
        pop.classList.add('hidden');
      });
      pop.appendChild(b);
    });
    btn.addEventListener('click', function () { pop.classList.toggle('hidden'); });
    document.addEventListener('click', function (ev) {
      if (!pop.contains(ev.target) && ev.target !== btn) pop.classList.add('hidden');
    });
    var holder = el('span', { class: 'theme-holder' }, [btn, pop]);
    if (anchor && anchor.parentNode === bar) bar.insertBefore(holder, anchor);
    else bar.appendChild(holder);
  }

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* Count a number up, arcade-scoreboard style — a gentle back-out overshoot
     (ticks slightly past the final number, then settles) reads as a lot
     more satisfying than a flat ease-out, for basically free. */
  function countUp(node, to, ms) {
    to = to || 0;
    if (reduced || !to) { node.textContent = String(to); return; }
    var start = performance.now(), dur = ms || 700;
    var c1 = 1.15, c3 = c1 + 1;
    (function step(t) {
      var k = Math.min(1, (t - start) / dur);
      var eased = k >= 1 ? 1 : 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
      node.textContent = String(Math.max(0, Math.round(to * eased)));
      if (k < 1) requestAnimationFrame(step);
      else node.textContent = String(to);
    })(start);
  }

  /* A brief, contained screen shake — targets .wrap (the actual page
     content) rather than <body>, so the fixed-position confetti canvas,
     toasts, and overlays stay perfectly still while the room itself
     "feels" the impact. */
  function screenShake() {
    if (reduced) return;
    var target = $('.wrap') || document.body;
    target.classList.remove('mlt-shake');
    void target.offsetWidth; /* restart the animation even if one is already playing */
    target.classList.add('mlt-shake');
    setTimeout(function () { target.classList.remove('mlt-shake'); }, 460);
  }

  /* A quick full-viewport radial flash in the given color — the "camera
     flash" that sells a big moment as an actual impact, not just more
     particles falling. */
  function flashBurst(color) {
    if (reduced) return;
    var f = document.getElementById('mltFlash');
    if (!f) {
      f = el('div', { class: 'mlt-flash', id: 'mltFlash' });
      document.body.appendChild(f);
    }
    f.style.background = 'radial-gradient(circle at 50% 38%, ' + (color || '#ffffff') + ' 0%, transparent 68%)';
    f.classList.remove('mlt-flash-active');
    void f.offsetWidth;
    f.classList.add('mlt-flash-active');
  }

  /* Mirrors the [data-game="..."] --game-accent values in styles.css —
     needed here too because the arcade-row overlay renders on the HUB
     page (index/host/join), which never carries a data-game attribute
     of its own, so the landing cabinet's glow is set inline per slug
     rather than inherited from a page-level CSS variable. */
  var GAME_ACCENT = {
    'would-you-rather': '#ff6a2d', 'two-truths': '#ff2d95', 'hill-to-die-on': '#b6ff3b',
    'hometown-trivia': '#ffd23f', 'confidently-wrong': '#ff5c5c', 'group-brain': '#9d6bff',
    'doodle-chain': '#3dff9e', 'speed-sketch': '#2bffe0', 'taboo-chain': '#ff3b7a',
    'fibbers-court': '#7b6bff', 'tier-list-live': '#ffb23f', alibi: '#4a8cff',
    breach: '#3dffc8', 'vault-run': '#e8b23f', wavelength: '#2da8ff',
    hanabi: '#ff6fae', saboteur: '#e84a3f', balance: '#5ad1c5',
    'most-likely-to': '#e83dff'
  };

  /* The hub -> game "arcade row" transition. Clicking into a game slides
     the camera sideways past a row of cabinet machines — most showing
     only idle static — and decelerates to a stop on the one cabinet
     that matches the chosen game, its screen lighting up with that
     game's own icon. A white zap sells the "teleported in" instant
     right as the page navigates. The instant the new page paints, a
     matching zap-flash fades fast to reveal that game's OWN theme
     (its own --accent from the per-game CSS, not the hub's cyan) —
     deliberately NOT another arcade beat, since the game itself isn't
     the arcade. A sessionStorage flag bridges the two halves across
     the hard page load a plain location.href causes. Skips entirely
     under reduced motion, where it just navigates immediately. */
  function portalTo(url, slug) {
    if (reduced) { location.href = url; return; }
    var info = gameInfo(slug) || { slug: slug, name: '' };
    var pool = GAMES.filter(function (g) { return g.slug !== info.slug; });
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    var decoys = pool.slice(0, Math.min(6, pool.length));
    var landAt = Math.min(4, decoys.length);
    var cabs = decoys.slice(0, landAt).concat([info], decoys.slice(landAt));

    var overlay = el('div', { class: 'mlt-arcaderow' });
    var track = el('div', { class: 'mlt-cabinet-track' });
    var targetEl = null;
    cabs.forEach(function (g) {
      var isTarget = g.slug === info.slug;
      var screen = isTarget
        ? el('div', { class: 'mlt-cab-screen mlt-cab-screen-live' }, [el('img', { src: '/assets/icons/' + g.slug + '.webp', alt: '' })])
        : el('div', { class: 'mlt-cab-screen' }, [el('div', { class: 'mlt-cab-static' })]);
      var cab = el('div', { class: 'mlt-cabinet' + (isTarget ? ' mlt-cabinet-target' : '') }, [screen, el('div', { class: 'mlt-cab-base' })]);
      if (isTarget) {
        targetEl = cab;
        cab.style.setProperty('--cab-glow', GAME_ACCENT[g.slug] || '#22e6ff');
      }
      track.appendChild(cab);
    });
    overlay.appendChild(track);
    document.body.appendChild(overlay);

    requestAnimationFrame(function () {
      var cabRect = targetEl.getBoundingClientRect();
      var overlayRect = overlay.getBoundingClientRect();
      var shift = (overlayRect.left + overlayRect.width / 2) - (cabRect.left + cabRect.width / 2);
      var finalX = shift;
      var startX = shift + (cabRect.width + 28) * 3.4;
      track.style.transform = 'translateX(' + startX + 'px)';
      void track.offsetWidth;
      track.style.transition = 'transform 0.95s cubic-bezier(.11,.82,.17,1)';
      track.style.transform = 'translateX(' + finalX + 'px)';
      setTimeout(function () {
        var zap = el('div', { class: 'mlt-zap' });
        zap.style.background = 'radial-gradient(circle at 50% 50%, #ffffff 0%, transparent 70%)';
        document.body.appendChild(zap);
        void zap.offsetWidth;
        zap.classList.add('mlt-zap-active');
        try { sessionStorage.setItem('mltPortal', '1'); } catch (e) {}
        setTimeout(function () { location.href = url; }, 210);
      }, 950);
    });
  }
  (function portalEntry() {
    var flagged = false;
    try { flagged = sessionStorage.getItem('mltPortal') === '1'; } catch (e) {}
    if (!flagged) return;
    try { sessionStorage.removeItem('mltPortal'); } catch (e) {}
    if (reduced) return;
    function mount() {
      var node = el('div', { class: 'mlt-zap mlt-zap-entry' });
      document.body.appendChild(node);
      setTimeout(function () { node.remove(); }, 500);
    }
    if (document.body) mount();
    else document.addEventListener('DOMContentLoaded', mount);
  })();

  /* Confetti cannon — no library, respects reduced motion. Three sources
     at once (a gentle rain from the top, plus two cannons firing inward
     from the bottom corners) with mixed particle shapes read as a real
     celebration rather than a sprinkle; paired with a screen shake and a
     color-matched flash so the moment has weight, not just more pixels. */
  function confetti(colors, ms) {
    if (reduced) return;
    var cv = document.getElementById('confetti');
    if (!cv) {
      cv = el('canvas', { id: 'confetti' });
      document.body.appendChild(cv);
    }
    var ctx = cv.getContext('2d');
    var w = cv.width = window.innerWidth;
    var h = cv.height = window.innerHeight;
    colors = colors && colors.length ? colors : ['#22e6ff', '#ff2d95', '#ffd23f', '#b6ff3b', '#9d6bff'];

    var bits = [];
    function addBit(x, y, vx, vy) {
      bits.push({
        x: x, y: y, vx: vx, vy: vy,
        s: 4 + Math.random() * 8,
        r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
        shape: Math.random() < 0.4 ? 'circle' : 'rect',
        c: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    for (var i = 0; i < 90; i++) {
      addBit(Math.random() * w, -20 - Math.random() * h * 0.5, (Math.random() - 0.5) * 2.4, 2 + Math.random() * 4);
    }
    for (var j = 0; j < 70; j++) {
      var a1 = -Math.PI * 0.62 + (Math.random() - 0.5) * 0.5, s1 = 7 + Math.random() * 7;
      addBit(w * 0.02, h * 0.98, Math.cos(a1) * s1, Math.sin(a1) * s1);
      var a2 = -Math.PI * 0.38 + (Math.random() - 0.5) * 0.5, s2 = 7 + Math.random() * 7;
      addBit(w * 0.98, h * 0.98, Math.cos(a2) * s2, Math.sin(a2) * s2);
    }

    var end = performance.now() + (ms || 3200);
    (function frame(t) {
      ctx.clearRect(0, 0, w, h);
      bits.forEach(function (b) {
        b.x += b.vx; b.y += b.vy; b.r += b.vr; b.vy += 0.05; b.vx *= 0.994;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.fillStyle = b.c;
        ctx.globalAlpha = 0.9;
        if (b.shape === 'circle') {
          ctx.beginPath(); ctx.arc(0, 0, b.s * 0.42, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillRect(-b.s / 2, -b.s / 2, b.s, b.s * 0.5);
        }
        ctx.restore();
      });
      if (t < end) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    })(performance.now());

    screenShake();
    flashBurst(colors[0]);
    bannerCelebrate();
  }

  /* Punches the current screen's podium key art (if it has one) exactly
     when confetti fires, so the banner reads as part of the win moment
     instead of a static image sitting under all the actual celebration. */
  function bannerCelebrate() {
    if (reduced) return;
    var b = document.querySelector('.screen:not(.hidden) .final-banner');
    if (!b) return;
    b.classList.remove('celebrate');
    void b.offsetWidth; /* restart the animation even if one is already playing */
    b.classList.add('celebrate');
    setTimeout(function () { b.classList.remove('celebrate'); }, 950);
  }

  /* ------------------------------------------------------------------ */
  /* shared final-standings podium — every game's own renderFinal() used  */
  /* to hand-build this (3 plinths, columns growing in, a leaderboard      */
  /* below 3rd place), each with its own subtly-copy-pasted bug: the       */
  /* reveal order grew 2nd → 1st → 3rd (so the winner appeared FIRST, not  */
  /* last — backwards for suspense), and confetti/the win sound fired the  */
  /* instant renderFinal() ran, before any column had even started         */
  /* growing — so the big payoff landed before the reveal it was supposed  */
  /* to punctuate. Centralized once, fixed once: reveal weakest → */
  /* strongest, and hand the caller a callback that fires exactly when the */
  /* #1 column finishes, so confetti/crown/screenshake can land ON the     */
  /* winner's reveal instead of a beat before it.                          */
  /* players: already sorted descending by score, each a plain object with */
  /* at least {name}; pass opts.score(p) for the score line and            */
  /* opts.colorIdx(p, rank) to resolve a color the same way each game      */
  /* already indexes into its own player list (falls back to rank). */
  function renderPodium(node, players, opts) {
    opts = opts || {};
    node.innerHTML = '';
    var top = (players || []).slice(0, 3);
    if (!top.length) return;
    var heights = [168, 122, 92];
    var cols = [null, null, null];
    [1, 0, 2].forEach(function (rank) {
      var p = top[rank];
      var slot = el('div', { class: 'plinth' });
      if (!p) { node.appendChild(slot); return; }
      var idx = opts.colorIdx ? opts.colorIdx(p, rank) : rank;
      var c = p.color || colorFor(idx);
      slot.appendChild(el('div', { class: 'head' }, [
        avatar(p.name, idx, null, p),
        el('div', { class: 'nm', text: p.name }),
        el('div', { class: 'sc', text: opts.score ? opts.score(p) : '' })
      ]));
      var col2 = el('div', { class: 'col', style: 'color:' + c }, [el('div', { class: 'rk', text: String(rank + 1) })]);
      slot.appendChild(col2);
      node.appendChild(slot);
      cols[rank] = col2;
    });
    var order = [2, 1, 0]; /* 3rd, then 2nd, then 1st — suspense builds up to the winner */
    order.forEach(function (rank, i) {
      var col = cols[rank];
      if (!col) return;
      setTimeout(function () {
        col.style.height = heights[rank] + 'px';
        if (rank === 0 && opts.onWinnerRevealed) {
          var done = false;
          function finish() { if (done) return; done = true; opts.onWinnerRevealed(); }
          col.addEventListener('transitionend', finish, { once: true });
          setTimeout(finish, 1000); /* fallback if transitionend never fires */
        }
      }, 140 + i * 220);
    });
  }

  /* Screen switching. Guarded against redundant calls: render() functions
     across every game call show() on every incoming bus message (often
     several times a second), not just on real phase changes — without this
     guard, toggling .hidden off-then-back-on for the screen that's already
     showing would replay its entrance animation constantly. With it, the
     transition plays exactly once per genuine phase change, which is also
     what makes it a reliable place to mask brief state-sync gaps. */
  var shownId = null;
  function show(id) {
    if (id === shownId) return;
    shownId = id;
    $$('.screen').forEach(function (s) { s.classList.add('hidden'); });
    var t = document.getElementById(id);
    if (t) t.classList.remove('hidden');
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('#toast');
    if (!t) {
      t = el('div', { class: 'toast', id: 'toast', role: 'status', 'aria-live': 'polite' });
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  var connStripTimer = null;
  function connStrip() {
    var t = document.getElementById('connStrip');
    if (!t) {
      t = el('div', { class: 'conn-strip', id: 'connStrip' });
      document.body.appendChild(t);
    }
    return t;
  }

  function wireStatus(bus, node) {
    bus.onStatus(function (s) {
      node.setAttribute('data-s', s);
      var label = { online: 'Connected', connecting: 'Connecting…', retrying: 'Reconnecting…', offline: 'Reconnecting…' }[s] || s;
      node.querySelector('.txt').textContent = label;
      connStrip();
      clearTimeout(connStripTimer);
      if (s === 'online') {
        document.body.classList.remove('conn-issue');
      } else {
        /* give a normal sub-second blip a chance to clear on its own before
           putting anything on screen for it — only a drop that actually
           lasts gets the loading-strip treatment */
        connStripTimer = setTimeout(function () {
          document.body.classList.add('conn-issue');
        }, 900);
      }
    });
  }

  function uid() {
    return 'p' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  }

  /* ------------------------------------------------------------------ */
  /* shared state broadcaster — every presenter's `broadcast(now)` used to */
  /* be hand-copied into each game file. The debounced path had a real bug */
  /* (found and fixed in Speed Sketch first): `clearTimeout(pubTimer);     */
  /* pubTimer = setTimeout(...)` ran on EVERY call, so a burst of updates  */
  /* arriving faster than the debounce window kept pushing the actual send */
  /* further out and could starve it indefinitely. Centralizing it here    */
  /* means every game gets the fix, and a new game can't reintroduce the   */
  /* bug by copy-pasting the old broken version.                           */
  /* opts: { debounceMs (default 500), publish: fn() — does that game's    */
  /* actual seq++/save()/bus.sendState() work }                            */
  /* Returns a broadcast(now) function with the exact same call signature  */
  /* every presenter already uses. */
  function createBroadcaster(opts) {
    opts = opts || {};
    var debounceMs = opts.debounceMs || 500;
    var publish = opts.publish || function () {};
    var lastPub = 0, pubTimer = null;
    function fire() {
      pubTimer = null;
      lastPub = Date.now();
      publish();
    }
    return function broadcast(now) {
      if (now) {
        clearTimeout(pubTimer);
        pubTimer = null;
        fire();
        return;
      }
      /* A send is already scheduled — let IT own the timer instead of
         pushing it back out. This is the actual fix: without this guard,
         repeated broadcast(false) calls (e.g. once per live stroke update
         while someone draws) can reset the wait forever. */
      if (pubTimer) return;
      var wait = Math.max(0, debounceMs - (Date.now() - lastPub));
      pubTimer = setTimeout(fire, wait);
    };
  }

  /* ------------------------------------------------------------------ */
  /* player presence / "is anyone still there" — a lightweight timestamp  */
  /* per player id, touched on every inbound message that carries one.    */
  /* Lets a quorum check ("has everyone voted/answered") exclude a phone   */
  /* that's gone quiet instead of hanging the whole room forever waiting   */
  /* on someone who's AFK or lost their phone, without actually removing   */
  /* them (their score/history stays intact — they just stop blocking      */
  /* advancement). Call touchPresence from the top of every onBusMessage,  */
  /* unconditionally, for every message carrying m.from. */
  function touchPresence(G, id) {
    if (!id) return;
    if (!G.lastSeenAt) G.lastSeenAt = {};
    G.lastSeenAt[id] = Date.now();
  }
  function isPlayerActive(G, id, staleMs) {
    var seen = G.lastSeenAt && G.lastSeenAt[id];
    if (!seen) return true; /* never recorded yet (just joined) — give the benefit of the doubt */
    return (Date.now() - seen) <= (staleMs || 40000);
  }
  /* The denominator a quorum check should actually use: every player minus
     whoever's gone stale. Never drops below 1 so a quorum check can't
     divide-by-zero or auto-complete against an empty room. */
  function activePlayers(G, players, staleMs) {
    var active = (players || []).filter(function (p) { return isPlayerActive(G, p.id, staleMs); });
    return active.length ? active : (players || []);
  }
  /* Player side: sends a tiny, cheap keepalive while sitting on a screen
     that otherwise wouldn't naturally talk to the host for a while (e.g.
     watching someone else draw, waiting out a long countdown). Nothing
     needs to handle 't':'ping' specially — presence is touched generically
     from m.from before any game's message-type branching runs. */
  function startHeartbeat(bus, getId, intervalMs) {
    return setInterval(function () {
      try { var id = getId(); if (id) bus.send({ t: 'ping', from: id }); } catch (e) {}
    }, intervalMs || 15000);
  }

  /* ------------------------------------------------------------------ */
  /* host-liveness watcher (player side) — if the host's tab dies without */
  /* sending the usual {t:'closed'} (crash, sleep, force-quit), a player   */
  /* is otherwise left staring at a frozen last-known screen with a green  */
  /* "Connected" pill and no signal the game is over. Call once right      */
  /* after the bus is created; feed it the current phase via getPhase() —  */
  /* only warns during an active round, never in the lobby (nothing to go  */
  /* stale) or on the final screen (the game's already over anyway). */
  function watchHostLiveness(bus, opts) {
    opts = opts || {};
    var timeoutMs = opts.timeoutMs || 25000;
    var lastSeen = Date.now(), warned = false, iv = null;
    bus.on(function (m) {
      if (m && (m.t === 'state' || m.t === 'closed')) { lastSeen = Date.now(); warned = false; }
    });
    iv = setInterval(function () {
      var phase = opts.getPhase ? opts.getPhase() : null;
      if (!phase || phase === 'lobby' || phase === 'final') return;
      if (!warned && Date.now() - lastSeen > timeoutMs) {
        warned = true;
        if (opts.onStale) opts.onStale();
        else toast('Host seems to have disappeared — check the big screen');
      }
    }, 4000);
    return function stop() { clearInterval(iv); };
  }

  /* ------------------------------------------------------------------ */
  /* tester mode — lets the host run a room solo by filling the empty seats */
  /* with bot "players" that live entirely inside the presenter's own tab:  */
  /* no second browser, no real bus traffic for them, just synthetic        */
  /* messages fed straight into the presenter's existing onBusMessage(), so */
  /* every bot action runs through the exact same scoring/validation code a */
  /* real player's message would. Activated from the presenter's start      */
  /* screen by typing a special code (not a real room code) instead of      */
  /* hitting "Create new room" normally — see parseTesterCode. */
  var TESTER_CODE = 'T3ST';
  var BOT_NAMES = ['Birdie', 'Max', 'Nova', 'Quinn', 'Sage', 'Remy', 'Finn', 'Juno'];

  /* Returns a bot count (1-8, default 3) if `raw` is the tester code
     (optionally followed by a digit, e.g. "T3ST5"), else null. */
  function parseTesterCode(raw) {
    var code = (raw || '').trim().toUpperCase();
    var m = code.match(new RegExp('^' + TESTER_CODE + '([1-8])?$'));
    if (!m) return null;
    return m[1] ? parseInt(m[1], 10) : 3;
  }

  function makeBotPlayer(i) {
    return {
      id: 'bot_' + i + '_' + Math.random().toString(36).slice(2, 7),
      name: 'Bot ' + BOT_NAMES[i % BOT_NAMES.length],
      isBot: true,
      emoji: '🤖',
      color: colorFor(i + 1)
    };
  }

  /* Pushes `count` bot players directly into G.players (same shape a real
     'hello' handler would produce) and marks the room as tester mode. Call
     right after a fresh newRoom(). Returns the array of bots created. */
  function enterTesterMode(G, count) {
    G.testerMode = true;
    if (!G.lastSeenAt) G.lastSeenAt = {};
    count = Math.max(1, Math.min(8, count || 3));
    var bots = [];
    for (var i = 0; i < count; i++) {
      var bot = makeBotPlayer(i);
      G.players.push(bot);
      G.lastSeenAt[bot.id] = Date.now();
      bots.push(bot);
    }
    return bots;
  }

  /* Ticks `actFn` on an interval while G.testerMode is on, and keeps every
     bot's presence fresh so the AFK/activePlayers quorum logic never
     excludes them for going quiet between ticks. actFn is each game's own
     function that inspects G.phase and feeds synthetic messages into that
     game's onBusMessage for whichever bots haven't acted yet. A bot-logic
     bug is swallowed (logged, not thrown) so it can never take down a real
     game the host is trying to test. */
  function startBotLoop(G, actFn, intervalMs) {
    return setInterval(function () {
      if (!G || !G.testerMode) return;
      (G.players || []).forEach(function (p) { if (p.isBot) touchPresence(G, p.id); });
      try { actFn(); } catch (e) { console.warn('[tester bots] action failed:', e); }
    }, intervalMs || 1100);
  }

  /* Small "TESTER MODE" tag dropped into the header so a bot-filled room
     never gets mistaken for a real one. Safe to call more than once. */
  function markTesterBadge(container) {
    if (!container || container.querySelector('.tester-badge')) return;
    var badge = document.createElement('span');
    badge.className = 'tag tester-badge';
    badge.textContent = '🤖 TESTER MODE';
    badge.style.cssText = 'border-color:var(--gold);color:var(--gold);margin-left:8px;flex:none';
    container.appendChild(badge);
  }

  /* Removes the badge markTesterBadge adds, if present. The badge lives in
     the static header bar, not inside any screen the normal game re-renders,
     so nothing else ever clears it — without this, once a tab has used
     tester mode even one time, every later room it creates (real ones
     included) would carry the "TESTER MODE" tag forever. */
  function clearTesterBadge(container) {
    if (!container) return;
    var badge = container.querySelector('.tester-badge');
    if (badge) badge.parentNode.removeChild(badge);
  }

  /* One call to fully leave tester mode: stops the bot loop so it can never
     outlive the room it was running for, clears G.testerMode so a later
     room made in this same tab isn't silently still "tester" underneath,
     and removes the visible badge. Call this at the top of both newRoom()
     and closeRoom(), unconditionally — it's a safe no-op when tester mode
     was never used. Returns null so callers can reassign their botTimer
     variable straight from the call: botTimer = MLT.exitTesterMode(...). */
  function exitTesterMode(G, botTimer, badgeContainer) {
    if (botTimer) clearInterval(botTimer);
    if (G) G.testerMode = false;
    clearTesterBadge(badgeContainer);
    return null;
  }

  function store(key, val) {
    try {
      if (val === undefined) {
        var raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      }
      if (val === null) { localStorage.removeItem(key); return null; }
      localStorage.setItem(key, JSON.stringify(val));
      return val;
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ */
  /* shuffle playlist — chain a few games together under one room code   */
  /* ------------------------------------------------------------------ */
  /* min/max are the real lobby gates each game's own presenter enforces
     (kept here too so the hub and the persistent lobby can show/recommend
     against headcount without needing to load every game's JS). Standard
     ceiling across the board is 10. Hanabi is the one exception for now —
     its hand-size economy breaks down past 6 players — flagged for its
     planned rework instead of raised blindly. */
  var GAMES = [
    { slug: 'most-likely-to', name: 'Most Likely To', emoji: '🎉', mode: 'versus', min: 2, max: 10 },
    { slug: 'would-you-rather', name: 'Would You Rather', emoji: '🌶️', mode: 'versus', min: 2, max: 10 },
    { slug: 'two-truths', name: 'Two Truths and a Room', emoji: '🤥', mode: 'versus', min: 3, max: 10 },
    { slug: 'hill-to-die-on', name: 'Hill to Die On', emoji: '⛰️', mode: 'versus', min: 3, max: 10 },
    { slug: 'hometown-trivia', name: 'Hometown Trivia', emoji: '🏠', mode: 'versus', min: 3, max: 10 },
    { slug: 'confidently-wrong', name: 'Confidently Wrong', emoji: '🎯', mode: 'versus', min: 2, max: 10 },
    { slug: 'group-brain', name: 'Group Brain', emoji: '🧠', mode: 'versus', min: 2, max: 10 },
    { slug: 'doodle-chain', name: 'Doodle Chain', emoji: '🎨', mode: 'versus', min: 3, max: 10 },
    { slug: 'speed-sketch', name: 'Speed Sketch', emoji: '✏️', mode: 'versus', min: 3, max: 10 },
    { slug: 'taboo-chain', name: 'Taboo Chain', emoji: '🤐', mode: 'versus', min: 3, max: 10 },
    { slug: 'fibbers-court', name: "Fibbers' Court", emoji: '⚖️', mode: 'versus', min: 3, max: 10 },
    { slug: 'tier-list-live', name: 'Tier List Live', emoji: '🏆', mode: 'versus', min: 3, max: 10 },
    { slug: 'alibi', name: 'Alibi', emoji: '🕵️', mode: 'versus', min: 3, max: 10 },
    { slug: 'breach', name: 'Breach', emoji: '🔓', mode: 'coop', min: 2, max: 10 },
    { slug: 'vault-run', name: 'Vault Run', emoji: '💰', mode: 'coop', min: 2, max: 10 },
    { slug: 'wavelength', name: 'Wavelength Sync', emoji: '📡', mode: 'coop', min: 2, max: 10 },
    { slug: 'hanabi', name: 'Hanabi Night', emoji: '🎆', mode: 'versus', min: 2, max: 10 },
    { slug: 'saboteur', name: 'Secret Saboteur', emoji: '🗡️', mode: 'coop', min: 3, max: 10 },
    { slug: 'balance', name: 'Tower of Balance', emoji: '🤹', mode: 'versus', min: 4, max: 10 }
  ];

  function gameInfo(slug) {
    for (var i = 0; i < GAMES.length; i++) if (GAMES[i].slug === slug) return GAMES[i];
    return null;
  }

  /* Headcount fit, used by both the hub (no live room yet, just "how many
     are we") and the persistent lobby (a real player count already in
     hand). 'good' = within range, 'low'/'high' = outside it (still
     joinable, just flagged), null n = no opinion (show neutral). */
  function fitFor(game, n) {
    if (!game || !n) return null;
    if (n < game.min) return 'low';
    if (n > game.max) return 'high';
    return 'good';
  }
  function recommendForCount(n) {
    if (!n) return GAMES.slice();
    return GAMES.filter(function (g) { return fitFor(g, n) === 'good'; });
  }

  /* ------------------------------------------------------------------ */
  /* room directory — lets a global (not per-game) screen find a room     */
  /* without already knowing its game: a bare "enter code" box can resolve */
  /* which game a code belongs to, and a "browse public games" list can    */
  /* show every room whose host opted into being listed. Built on top of   */
  /* MLT.createDirectory() in bus.js, which is just a plain pub/sub        */
  /* connection to the same brokers games already use — this just agrees   */
  /* on the two topic shapes both the host side and the browse/lookup      */
  /* side need to use the same way.                                        */
  /* ------------------------------------------------------------------ */
  function dirLookupTopic(code) { return 'mltg2/lookup/' + code; }
  function dirPubTopic(code) { return 'mltg2/pub/' + code; }

  /* Host side: call once right after a room is (re)created, again any time
     the player count changes, and periodically (every ~20s) while the room
     stays open — a public listing with no freshness signal would otherwise
     show a room forever even after the host's tab crashed without a clean
     close. opts: { code, slug, vis: 'public'|'private', n: player count }. */
  function announceRoom(dir, opts) {
    if (!dir || !opts || !opts.code) return;
    dir.publish(dirLookupTopic(opts.code), { v: 1, slug: opts.slug, vis: opts.vis, ts: Date.now() }, true);
    if (opts.vis === 'public') {
      var info = gameInfo(opts.slug) || {};
      dir.publish(dirPubTopic(opts.code), {
        v: 1, slug: opts.slug, name: info.name || opts.slug, emoji: info.emoji || '🎮',
        n: opts.n || 0, ts: Date.now()
      }, true);
    } else {
      dir.publish(dirPubTopic(opts.code), null, true); /* not (or no longer) public — clear any old listing */
    }
  }

  /* Host side: call on room close (and when a room goes from public back to
     private) so it stops showing up anywhere for anyone who looks it up. */
  function clearRoomAnnounce(dir, code) {
    if (!dir || !code) return;
    dir.publish(dirLookupTopic(code), null, true);
    dir.publish(dirPubTopic(code), null, true);
  }

  /* A directory-listed entry older than this is treated as dead rather than
     trusted forever — covers a host whose tab closed, crashed, or lost power
     without ever sending the clearing message. Comfortably longer than the
     ~20s re-announce interval hosts use, so a couple of missed beats don't
     make a genuinely open room flicker out of the list. */
  var DIR_STALE_MS = 65000;

  function shuffleGames(n) {
    var pool = GAMES.slice();
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, Math.min(n || 3, pool.length));
  }

  /* ------------------------------------------------------------------ */
  /* cross-game running tally — carried forward as a URL param each time  */
  /* the host advances the room into a new game, so "session standings"  */
  /* keep adding up until the host closes the room                       */
  /* ------------------------------------------------------------------ */
  function b64encode(str) {
    try { return btoa(unescape(encodeURIComponent(str))); } catch (e) { return ''; }
  }
  function b64decode(str) {
    try { return decodeURIComponent(escape(atob(str))); } catch (e) { return ''; }
  }
  /* Keyed by name, not player id: each game keeps its own independent
     identity store (mlt.me.v1, wyr.me.v1, tl.me.v1, ...), so the same
     person gets a brand new id every time the lobby moves to a different
     game — id can't be used to recognize "the same player" across games.
     The name they typed is the one thing that travels with them (it's
     already carried forward via ?nm= on every auto-rejoin), so the running
     tally matches players by a normalized version of it instead. */
  function tallyKey(name) { return String(name || '').trim().toLowerCase(); }
  function decodeTally(raw) {
    var map = {};
    if (!raw) return map;
    try {
      var arr = JSON.parse(b64decode(raw));
      arr.forEach(function (r) {
        if (r && r.name) map[tallyKey(r.name)] = { name: r.name, total: +r.total || 0, emoji: r.emoji || '', color: r.color || '' };
      });
    } catch (e) {}
    return map;
  }
  function encodeTally(map) {
    var arr = Object.keys(map).map(function (k) {
      var r = map[k];
      return { name: r.name, total: r.total, emoji: r.emoji || '', color: r.color || '' };
    });
    return b64encode(JSON.stringify(arr));
  }
  /* Fold this game's final per-player points (players[].pts, 0 for games
     with no per-player score such as Doodle Chain) into whatever tally
     came in on the URL from the previous game in this lobby session.
     Also carries each player's chosen look (emoji/color) forward — it's
     the same by-name map, so the recap slideshow's standings can render
     real avatars instead of generic initials. */
  function mergeTally(players) {
    var map = decodeTally(qsGlobal('tally'));
    (players || []).forEach(function (p) {
      if (!p || !p.name) return;
      var k = tallyKey(p.name);
      var cur = map[k] || { name: p.name, total: 0 };
      cur.name = p.name;
      cur.total = (cur.total || 0) + (p.pts || 0);
      if (p.emoji) cur.emoji = p.emoji;
      if (p.color) cur.color = p.color;
      map[k] = cur;
    });
    return map;
  }
  function tallyRows(map) {
    return Object.keys(map)
      .map(function (k) { return { name: map[k].name, total: map[k].total, emoji: map[k].emoji, color: map[k].color }; })
      .sort(function (a, b) { return b.total - a.total; });
  }
  /* ------------------------------------------------------------------ */
  /* end-of-night recap — a highlight reel of every game's awards,        */
  /* carried forward on the URL the same way the tally is, so the host    */
  /* can close out the night with an animated slideshow instead of just   */
  /* walking away from the last game played                               */
  /* ------------------------------------------------------------------ */
  function decodeRecap(raw) {
    if (!raw) return [];
    try {
      var arr = JSON.parse(b64decode(raw));
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function encodeRecap(arr) { return b64encode(JSON.stringify(arr || [])); }

  function currentGameInfo() {
    try {
      var seg = global.location.pathname.split('/').filter(Boolean)[0];
      return gameInfo(seg);
    } catch (e) { return null; }
  }

  /* Awards come in as {t,p,c,d} with p = a player id local to *this*
     game's G.players — resolve it to a name (and look) right now, since
     ids don't survive the jump to the next game (see tallyKey above).
     A game with no per-player awards (Doodle Chain never passes any) or
     one with nothing worth showing just adds nothing — the reel only
     grows when there's a real highlight to carry. */
  function mergeRecap(players, awards) {
    var list = decodeRecap(qsGlobal('recap'));
    var info = currentGameInfo();
    if (info && awards && awards.length) {
      var byId = {};
      (players || []).forEach(function (p) { if (p) byId[p.id] = p; });
      var named = awards.map(function (a) {
        var p = byId[a.p];
        if (!p) return null;
        return { t: a.t, name: p.name, c: a.c, d: a.d, emoji: p.emoji || '', color: p.color || '' };
      }).filter(Boolean);
      if (named.length) list.push({ slug: info.slug, name: info.name, emoji: info.emoji, awards: named });
    }
    return list;
  }

  /* Carry the current page's transport override (?bus=bc for the local
     BroadcastChannel test mode, ?relay= for a pinned broker) forward into
     every lobby navigation — otherwise a test room would silently fall back
     to the real public brokers the moment it advanced into a second game. */
  function transportParams() {
    var out = '';
    var b = qsGlobal('bus'); if (b) out += '&bus=' + encodeURIComponent(b);
    var r = qsGlobal('relay'); if (r) out += '&relay=' + encodeURIComponent(r);
    return out;
  }
  function qsGlobal(name) {
    try {
      var m = new RegExp('[?&]' + name + '=([^&]*)').exec(global.location.search);
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------------------ */
  /* persistent lobby — the room stays open across games: nobody rejoins,  */
  /* a running cross-game tally keeps score, and the host either picks    */
  /* what's next directly or lets the room vote on it                     */
  /* ------------------------------------------------------------------ */

  /* Presenter side: on the final screen, mount the "keep the party going"
     panel above Play Again/New room — session standings so far, a legacy
     Shuffle "Next up" button when a playlist queue is still active, a free
     pick of any game, and a live room vote. Everyone stays on the same
     room code the whole time; only the URL's ?tally= travels forward. */
  function renderPlaylistCTA(opts) {
    var old = document.getElementById('mltLobbyBar');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    if (!opts || !opts.code) return;
    var anchor = $('#btnAgain');
    if (!anchor) return;
    var card = anchor.closest ? anchor.closest('.card') : null;
    var mountParent = card ? card.parentNode : anchor.parentNode.parentNode;
    var mountBefore = card || anchor.parentNode;
    if (!mountParent) return;

    var tallyMap = mergeTally(opts.players);
    var tallyParam = encodeTally(tallyMap);
    var rows = tallyRows(tallyMap);
    var recapList = mergeRecap(opts.players, opts.awards);
    var recapParam = encodeRecap(recapList);

    function goTo(slug, rest) {
      try { opts.send({ t: 'advance', slug: slug, r: opts.code, tally: tallyParam, recap: recapParam, pl: rest || [] }); } catch (e) {}
      setTimeout(function () {
        global.location.href = '/' + slug + '/present.html?r=' + opts.code + '&auto=1&tally=' + encodeURIComponent(tallyParam) +
          '&recap=' + encodeURIComponent(recapParam) +
          (rest && rest.length ? '&pl=' + rest.join(',') : '') + transportParams();
      }, 150);
    }

    var wrap = el('div', { class: 'card lobby-bar', id: 'mltLobbyBar' });

    var briefRow = el('div', { class: 'row tight between', style: 'margin-bottom:10px' });
    var briefLbl = el('span', { class: 'tiny', text: 'Role briefings for the next game: ' });
    var briefBtns = el('div', { class: 'row tight' });
    var briefButtons = [];
    function paintBriefButtons() {
      var cur = briefMode();
      briefButtons.forEach(function (pair2) {
        var on = cur === pair2[0];
        pair2[1].style.borderColor = on ? 'var(--cyan)' : '';
        pair2[1].style.color = on ? 'var(--cyan)' : '';
      });
    }
    [['auto', 'Auto'], ['always', 'Always'], ['off', 'Off']].forEach(function (pair) {
      var b = el('button', { class: 'ghost mini', text: pair[1] });
      b.addEventListener('click', function () { setBriefMode(pair[0]); paintBriefButtons(); });
      briefButtons.push([pair[0], b]);
      briefBtns.appendChild(b);
    });
    paintBriefButtons();
    briefRow.appendChild(briefLbl);
    briefRow.appendChild(briefBtns);
    wrap.appendChild(briefRow);
    wrap.appendChild(el('p', { class: 'tiny', style: 'margin:-6px 0 12px', text: 'Auto shows the rules card until each phone\u2019s seen a game a few times, then skips it for them automatically.' }));

    if (rows.length) {
      var standings = el('div', { class: 'lobby-standings' }, [
        el('div', { class: 'kicker' }, [document.createTextNode('Lobby standings this session')])
      ]);
      rows.forEach(function (r, i) {
        standings.appendChild(el('div', { class: 'lobby-row' }, [
          el('span', { class: 'lobby-rank', text: '#' + (i + 1) }),
          avatar(r.name, i, null, r),
          el('span', { class: 'lobby-name', text: r.name }),
          el('span', { class: 'lobby-pts', text: r.total + ' pts' })
        ]));
      });
      wrap.appendChild(standings);
    }

    var actions = el('div', { class: 'row tight lobby-actions' });

    if (opts.playlist && opts.playlist.length) {
      var next = opts.playlist[0], rest = opts.playlist.slice(1), info = gameInfo(next);
      var nextBtn = el('button', {
        class: 'big', text: '▶ Next up: ' + (info ? info.emoji + ' ' + info.name : next)
      });
      nextBtn.addEventListener('click', function () { nextBtn.disabled = true; goTo(next, rest); });
      actions.appendChild(nextBtn);
    }

    var pickBtn = el('button', { class: 'ghost', text: '🎲 Pick next game' });
    var pickGrid = el('div', { class: 'lobby-pick-grid hidden' });
    GAMES.forEach(function (g) {
      var gb = el('button', { class: 'ghost mini', text: g.emoji + ' ' + g.name });
      gb.addEventListener('click', function () { gb.disabled = true; goTo(g.slug, []); });
      pickGrid.appendChild(gb);
    });
    pickBtn.addEventListener('click', function () { pickGrid.classList.toggle('hidden'); });

    if (opts.bus) {
      var voteBtn = el('button', { class: 'ghost', text: '🗳️ Let the room vote' });
      var voteBox = el('div', { class: 'lobby-vote-box hidden' });

      voteBtn.addEventListener('click', function () {
        voteBtn.disabled = true; pickBtn.disabled = true;
        var choices = shuffleGames(4);
        var counts = {}, voters = {};
        choices.forEach(function (g) { counts[g.slug] = 0; });
        var secs = 20, endsAt = Date.now() + secs * 1000;
        try { opts.send({ t: 'lobbypoll', choices: choices.map(function (g) { return g.slug; }), secs: secs }); } catch (e) {}
        voteBox.classList.remove('hidden');

        function draw() {
          voteBox.innerHTML = '';
          var left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
          voteBox.appendChild(el('div', { class: 'kicker', text: 'Room is voting… ' + left + 's' }));
          var max = Math.max(1, choices.reduce(function (m, g) { return Math.max(m, counts[g.slug] || 0); }, 0));
          choices.forEach(function (g) {
            var n = counts[g.slug] || 0;
            voteBox.appendChild(el('div', { class: 'lobby-vote-row' }, [
              el('span', { class: 'lobby-vote-label', text: g.emoji + ' ' + g.name }),
              el('div', { class: 'lobby-vote-track' }, [el('i', { style: 'width:' + Math.round(n / max * 100) + '%' })]),
              el('span', { class: 'lobby-vote-n', text: String(n) })
            ]));
          });
        }
        draw();

        function onVote(m) {
          if (!m || m.t !== 'lobbyvote' || !m.from || counts[m.pick] === undefined) return;
          voters[m.from] = m.pick;
          Object.keys(counts).forEach(function (k) { counts[k] = 0; });
          Object.keys(voters).forEach(function (v) { counts[voters[v]]++; });
          draw();
        }
        opts.bus.on(onVote);
        var iv = setInterval(draw, 500);
        setTimeout(function () {
          clearInterval(iv);
          var top = choices.slice().sort(function (a, b) { return (counts[b.slug] || 0) - (counts[a.slug] || 0); })[0];
          voteBox.appendChild(el('div', { class: 'kicker', text: 'Winner: ' + top.emoji + ' ' + top.name }));
          setTimeout(function () { goTo(top.slug, []); }, 900);
        }, secs * 1000 + 300);
      });

      actions.appendChild(pickBtn);
      actions.appendChild(voteBtn);
      wrap.appendChild(actions);
      wrap.appendChild(pickGrid);
      wrap.appendChild(voteBox);
    } else {
      actions.appendChild(pickBtn);
      wrap.appendChild(actions);
      wrap.appendChild(pickGrid);
    }

    /* "we're done for real" lives in its own quiet row, set apart from the
       keep-playing actions above it — this is the one choice that ends the
       room instead of continuing it. */
    var endRow = el('div', { class: 'lobby-end-row' }, [
      el('span', { class: 'tiny', text: 'Calling it a night?' })
    ]);
    var endBtn = el('button', { class: 'ghost mini lobby-end-btn', text: '🌙 End the night' });
    endBtn.addEventListener('click', function () {
      renderNightRecap({ recap: recapList, rows: rows, wrap: wrap });
    });
    endRow.appendChild(endBtn);
    wrap.appendChild(endRow);

    mountParent.insertBefore(wrap, mountBefore);
  }

  /* ------------------------------------------------------------------ */
  /* end-of-night recap slideshow — the room's own little awards          */
  /* ceremony: a full-screen, auto-advancing reel of every game's         */
  /* highlights followed by the final standings, then the room is done.   */
  /* Self-mounted the same way the lobby-poll overlay is, so it needs no   */
  /* per-game HTML and works identically on every one of the twelve games.*/
  /* ------------------------------------------------------------------ */
  function renderNightRecap(data) {
    var old = document.getElementById('mltRecapOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);

    var slides = [{ kind: 'cover' }];
    (data.recap || []).forEach(function (g) { slides.push({ kind: 'game', game: g }); });
    slides.push({ kind: 'standings' });

    function hashIdx(name) {
      var s = String(name || ''), h = 0;
      for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
      return Math.abs(h) % 8;
    }

    var idx = 0, timer = null;
    var DUR = 6000;

    var overlay = el('div', { class: 'recap-overlay', id: 'mltRecapOverlay' });
    var bar = el('div', { class: 'recap-progress' });
    slides.forEach(function () {
      bar.appendChild(el('i', { class: 'recap-seg' }, [el('i', { class: 'recap-fill' })]));
    });
    var stage = el('div', { class: 'recap-stage' });
    var closeBtn = el('button', { class: 'ghost mini recap-close', text: '✕ End' });
    var prevBtn = el('button', { class: 'ghost mini recap-nav', text: '‹ Back' });
    var nextBtn = el('button', { class: 'ghost mini recap-nav', text: 'Next ›' });

    function clearTimer() { if (timer) { clearTimeout(timer); timer = null; } }

    function renderCover() {
      var n = (data.recap || []).length;
      return el('div', { class: 'recap-slide recap-cover' }, [
        el('div', { class: 'kicker', text: 'End of the night' }),
        el('h1', { text: "🌙 That's a wrap" }),
        el('p', { class: 'recap-sub', text: n
          ? (n + (n === 1 ? ' game' : ' games') + ' played tonight — here’s how it went.')
          : 'Here’s how tonight went.' })
      ]);
    }
    function renderGameSlide(g) {
      var box = el('div', { class: 'recap-slide recap-game' }, [
        el('div', { class: 'kicker', text: 'Awards' }),
        el('h2', { text: (g.emoji || '') + ' ' + g.name })
      ]);
      var grid = el('div', { class: 'awards' });
      (g.awards || []).forEach(function (aw) {
        grid.appendChild(el('div', { class: 'award', style: '--ac:' + aw.c }, [
          el('div', { class: 't', text: aw.t }),
          el('div', { class: 'w' }, [avatar(aw.name, hashIdx(aw.name), null, aw), el('span', { text: aw.name })]),
          el('div', { class: 'd', text: aw.d })
        ]));
      });
      box.appendChild(grid);
      return box;
    }
    function renderStandings() {
      var box = el('div', { class: 'recap-slide recap-standings' }, [
        el('div', { class: 'kicker', text: 'Session standings' }),
        el('h2', { text: 'Final tally' })
      ]);
      var rows = data.rows || [];
      if (!rows.length) {
        box.appendChild(el('p', { class: 'tiny', text: 'No points recorded tonight.' }));
        return box;
      }
      var podium = el('div', { class: 'podium' });
      box.appendChild(podium);
      renderPodium(podium, rows, {
        score: function (p) { return p.total + ' pts'; },
        colorIdx: function (p) { return hashIdx(p.name); },
        onWinnerRevealed: function () {
          confetti();
          if (global.MLT && global.MLT.audio) global.MLT.audio.sfx('crown');
        }
      });
      if (rows.length > 3) {
        var lb = el('div', { class: 'lb' });
        rows.slice(3).forEach(function (p, i) {
          lb.appendChild(el('div', { class: 'lbrow' }, [
            el('div', { class: 'rank', text: String(i + 4) }),
            el('div', { class: 'name' }, [avatar(p.name, hashIdx(p.name), null, p), el('span', { text: p.name })]),
            el('div', { class: 'pts', text: p.total + ' pts' })
          ]));
        });
        box.appendChild(lb);
      }
      return box;
    }

    function draw() {
      clearTimer();
      stage.innerHTML = '';
      var s = slides[idx];
      var node = s.kind === 'cover' ? renderCover() : s.kind === 'game' ? renderGameSlide(s.game) : renderStandings();
      stage.appendChild(node);

      $$('.recap-seg', bar).forEach(function (seg, i) {
        seg.classList.remove('done', 'active');
        var fill = seg.firstChild;
        if (fill) { fill.style.transition = 'none'; fill.style.width = '0%'; }
        if (i < idx) { seg.classList.add('done'); if (fill) fill.style.width = '100%'; }
      });
      var curSeg = bar.children[idx];
      var curFill = curSeg && curSeg.firstChild;
      if (curSeg) curSeg.classList.add('active');

      prevBtn.disabled = idx === 0;
      nextBtn.textContent = idx === slides.length - 1 ? 'Done ✓' : 'Next ›';

      if (global.MLT && global.MLT.audio) global.MLT.audio.sfx(idx === 0 ? 'start' : 'whoosh');
      /* confetti + crown now fire from renderPodium's onWinnerRevealed,
         timed to land when the #1 column actually finishes growing instead
         of a beat before the reveal even starts. */

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (curFill) { curFill.style.transition = 'width ' + DUR + 'ms linear'; curFill.style.width = '100%'; }
        });
      });
      timer = setTimeout(function () { advance(1); }, DUR);
    }
    function advance(dir) {
      var n = idx + dir;
      if (n < 0) return;
      if (n >= slides.length) { closeOverlay(); return; }
      idx = n; draw();
    }
    function closeOverlay() {
      clearTimer();
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      if (data.wrap) {
        data.wrap.innerHTML = '';
        data.wrap.appendChild(el('div', { class: 'recap-done' }, [
          el('div', { class: 'kicker', text: 'Room closed' }),
          el('div', { text: "🌙 Thanks for playing — see you next time." })
        ]));
      }
    }

    prevBtn.addEventListener('click', function () { advance(-1); });
    nextBtn.addEventListener('click', function () { advance(1); });
    closeBtn.addEventListener('click', closeOverlay);

    overlay.appendChild(bar);
    overlay.appendChild(closeBtn);
    overlay.appendChild(stage);
    overlay.appendChild(el('div', { class: 'recap-navrow' }, [prevBtn, nextBtn]));
    document.body.appendChild(overlay);
    draw();
  }

  /* Player side: a host advancing the room broadcasts this — every
     connected phone follows straight into the next game, no re-scanning. */
  function handleAdvance(m, myName) {
    if (!m || m.t !== 'advance' || !m.slug || !m.r) return false;
    var url = '/' + m.slug + '/?r=' + m.r + '&auto=1' +
      (m.pl && m.pl.length ? '&pl=' + m.pl.join(',') : '') +
      (myName ? '&nm=' + encodeURIComponent(myName) : '') + transportParams();
    global.location.href = url;
    return true;
  }

  /* Player side: the host opened a "what's next" vote on the final screen —
     show a pick-one overlay; tapping a choice sends the vote straight back
     over the same room-code bus (the host is still listening on it, since
     nobody's navigated away yet). Auto-dismisses when the poll's timer
     ends even if the player didn't vote. */
  function handleLobbyPoll(m, sendVote) {
    if (!m || m.t !== 'lobbypoll' || !m.choices || !m.choices.length) return false;
    var old = document.getElementById('mltPollOverlay');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var box = el('div', { class: 'lobby-poll-overlay', id: 'mltPollOverlay' });
    var grid = el('div', { class: 'lobby-poll-grid' });
    m.choices.forEach(function (slug) {
      var info = gameInfo(slug);
      var b = el('button', { class: 'ghost', text: info ? info.emoji + ' ' + info.name : slug });
      b.addEventListener('click', function () {
        $$('.lobby-poll-grid button', box).forEach(function (x) { x.classList.remove('picked'); });
        b.classList.add('picked');
        try { sendVote({ t: 'lobbyvote', from: (global.__me && global.__me.id) || uid(), pick: slug }); } catch (e) {}
      });
      grid.appendChild(b);
    });
    box.appendChild(el('div', { class: 'lobby-poll-card' }, [
      el('div', { class: 'kicker', text: "What's next?" }),
      grid
    ]));
    document.body.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, ((m.secs || 20) + 1) * 1000);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* universal role-briefing + ready-up                                   */
  /* ------------------------------------------------------------------ */
  /* A short rules card with a Ready button, shown on every phone right
     before a game actually starts, plus a matching "getting the room
     ready" overlay on the host's TV. Self-mounted on both sides via one
     extra bus listener apiece (bus.on supports multiple listeners) — no
     per-game HTML, and no change to any game's own phase machine: the
     game's real start function only ever fires once every active human
     player has signaled ready, or the host forces it through.

     Per-player history lives in that player's own localStorage (not the
     room), so it auto-skips for THAT device once it's seen a given game
     3+ times — a veteran on a mixed newbie/veteran phone roster still
     gets the gate (their phone just auto-readies instantly instead of
     showing the card). A separate host-wide Auto/Always/Off preference
     (also localStorage, surfaced from the persistent lobby bar) overrides
     the per-device count either direction. */
  var BRIEF_MODE_KEY = 'mlt.briefmode';
  var BRIEF_COUNT_PREFIX = 'mlt.briefcount.';
  var BRIEF_SKIP_AFTER = 3;
  var BRIEF_GRACE_MS = 7000; /* before "Start anyway" appears on the TV */
  var BRIEF_REANNOUNCE_MS = 2500;

  var BRIEF_COPY = {
    'most-likely-to': { rules: [
      'A prompt drops on the big screen — who\u2019s most likely to do it?',
      'Everyone votes at once, right from their phone.',
      'The board reveals who got picked, and by how much.'
    ] },
    'would-you-rather': { rules: [
      'Two options each round — vote for the one you\u2019d actually pick.',
      'Whichever side the room favors LESS becomes the new baseline.',
      'The dares ratchet up round by round from there.'
    ] },
    'two-truths': { rules: [
      'Before playing, everyone writes 2 true facts and 1 lie about themselves.',
      'Each round surfaces one player\u2019s three statements.',
      'The room votes on which one is the lie.'
    ] },
    'hill-to-die-on': { rules: [
      'A hot take drops — slide yourself from disagree to agree.',
      'The two people furthest apart get 30 seconds to argue it out loud.',
      'Then the room votes again to see who actually swayed anybody.'
    ] },
    'hometown-trivia': { rules: [
      'Everyone quietly writes a few true facts about themselves up front.',
      'Each round, one fact gets read with no name attached.',
      'Guess who it belongs to — the author scores every time they stump someone.'
    ] },
    'confidently-wrong': { rules: [
      'Standard multiple-choice trivia — pick an answer.',
      'Before locking in, also wager \u00d71, \u00d72, or \u00d73 on how sure you are.',
      'Nail it and the wager pays off; miss it and it costs you the same.'
    ] },
    'group-brain': { rules: [
      'A numeric question drops — how many, how tall, how far.',
      'Everyone types their own best guess.',
      'Points scale with how close you land; the room\u2019s average gets revealed too.'
    ] },
    'doodle-chain': { rules: [
      'One phone draws a prompt. The next phone sees only that drawing and captions it.',
      'The next phone sees only the caption and draws THAT — on around the room.',
      'No scoring — once every chain unravels, the room just votes for its favorite.'
    ] },
    'speed-sketch': { rules: [
      'One player gets a secret word and draws it live against the clock.',
      'Every stroke streams to everyone else\u2019s phone as it happens.',
      'Free-type your guess — the faster you\u2019re right, the more it\u2019s worth.'
    ] },
    'taboo-chain': { rules: [
      'One phone gets a secret phrase plus 3 words it can\u2019t use.',
      'They race the clock typing clues while everyone else free-types guesses.',
      'Slip and use a banned word and that clue gets blocked \u2014 no do-overs.'
    ] },
    'fibbers-court': { rules: [
      'A real fact shows up missing its ending.',
      'Everyone privately writes a fake answer to fill the blank.',
      'The room votes anonymously for whichever one they believe is real.'
    ] },
    'tier-list-live': { rules: [
      'Privately sort the same items into S/A/B/C tiers on your own phone.',
      'Then the room builds ONE shared tier list together in real time \u2014 grab an item before someone else does.',
      'Whatever\u2019s fought over most gets one live argue-and-vote.'
    ] },
    'alibi': { rules: [
      'One phone gets secretly accused of a silly crime.',
      'Everyone else writes one interrogation question for them.',
      'Watch them answer live, then the room votes on who did it.'
    ] },
    'breach': { rules: [
      'Every puzzle splits the room in two: one phone gets the rulebook, another gets the panel.',
      'Only talking it through out loud solves it \u2014 roles rotate every puzzle.',
      'One shared clock, three shared strikes. The room escapes together or not at all.'
    ] },
    'vault-run': { rules: [
      'Same wire/dial/keypad puzzles as Breach \u2014 but this time it\u2019s push-your-luck.',
      'Clear a round, then choose: go All In for a bigger, harder round, or Walk and bank the score.',
      'A bust (3 strikes or the clock hitting zero) loses everything you haven\u2019t banked yet.'
    ] },
    'wavelength': { rules: [
      'One phone gets a secret spot on a hidden spectrum, and gives one clue.',
      'Everyone else nudges ONE shared dial toward it \u2014 there\u2019s no averaging, it\u2019s the same needle for everyone.',
      'Lock in once you\u2019re happy, or the 60-second clock resolves it for you.'
    ] },
    'hanabi': { rules: [
      'One player is on the clock each turn.',
      'Their secret item shows on every OTHER phone \u2014 never the TV, never their own screen.',
      'Describe it out loud (no saying the word) until they guess it, then it instantly flips to a new one.'
    ] },
    'saboteur': { rules: [
      'Everyone answers the same trivia together, building toward a team quota.',
      'Except one random phone secretly already knows the real answer \u2014 and might be quietly sinking the room.',
      'Vote them out before the clock runs out, or they walk away with it.'
    ] },
    'balance': { rules: [
      'Two teams, two separate balls on the TV.',
      'Everyone on a team tilts their phone together \u2014 the team\u2019s average tilt moves their ball.',
      'Bank checkpoints by holding the ball steady in the target zone before the other team does.'
    ] }
  };

  function briefCopy(slug) {
    return (BRIEF_COPY[slug] && BRIEF_COPY[slug].rules) ? BRIEF_COPY[slug] :
      { rules: ['Follow along with the big screen \u2014 the room will walk you through it.'] };
  }
  function briefMode() {
    var m = store(BRIEF_MODE_KEY);
    return (m === 'always' || m === 'off') ? m : 'auto';
  }
  function setBriefMode(m) {
    m = (m === 'always' || m === 'off') ? m : 'auto';
    store(BRIEF_MODE_KEY, m);
    return m;
  }
  function briefPlayCount(slug) {
    var n = store(BRIEF_COUNT_PREFIX + slug);
    return (typeof n === 'number' && n >= 0) ? n : 0;
  }
  function bumpBriefPlayCount(slug) {
    var n = briefPlayCount(slug) + 1;
    store(BRIEF_COUNT_PREFIX + slug, n);
    return n;
  }

  /* Host side. opts: { slug, bus, G } — G only needs .players and
     .lastSeenAt (every game's boilerplate already keeps both). Calls
     startFn() exactly once, either once every active human has readied
     up or the host taps "Start anyway". A fresh nonce each call means a
     repeated Start click (or a reopened gate) never gets confused with
     a stale one still winding down. */
  function briefHostGate(opts, startFn) {
    var slug = opts.slug, bus = opts.bus, G = opts.G;
    var mode = briefMode();
    if (mode === 'off' || !bus || !G) { startFn(); return; }

    var nonce = 'b' + Date.now() + Math.random().toString(36).slice(2, 7);
    var done = false;
    var readied = {};
    var overlay = null, announceTimer = null, drawTimer = null, graceTimer = null;
    var showForce = false;

    function activeHumans() {
      return activePlayers(G, G.players, 40000).filter(function (p) { return !p.isBot; });
    }
    function allReady() {
      return activeHumans().every(function (p) { return readied[p.id]; });
    }
    function finish() {
      if (done) return;
      done = true;
      clearInterval(announceTimer); clearInterval(drawTimer); clearTimeout(graceTimer);
      bus_off();
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
      startFn();
    }
    function onMsg(m) {
      if (!m || m.t !== 'ready' || m.nonce !== nonce || !m.from) return;
      readied[m.from] = true;
      draw();
      if (allReady()) finish();
    }
    /* bus.on() only ever appends — there's no off(), so a finished gate's
       listener would otherwise go on hearing every later 'ready' from a
       room that moved on to its NEXT game. Guard in-place instead. */
    function bus_off() { onMsg = function () {}; }

    function draw() {
      if (done) return;
      if (!overlay) {
        overlay = el('div', { class: 'mlt-ready-overlay', id: 'mltReadyOverlay' });
        document.body.appendChild(overlay);
      }
      var humans = activeHumans();
      var n = humans.filter(function (p) { return readied[p.id]; }).length;
      var card = el('div', { class: 'mlt-ready-card' }, [
        el('div', { class: 'kicker', text: 'Getting everyone ready' }),
        el('h2', { text: 'Rules are on their phones \ud83d\udcf1' }),
        el('div', { class: 'mlt-ready-count', text: n + ' / ' + humans.length + ' ready' })
      ]);
      var grid = el('div', { class: 'mlt-ready-grid' });
      humans.forEach(function (p, i) {
        var isReady = !!readied[p.id];
        grid.appendChild(el('div', { class: 'mlt-ready-chip ' + (isReady ? 'ready' : 'waiting') }, [
          el('span', { class: 'mark', text: isReady ? '\u2713' : '\u22ef' }),
          avatar(p.name, i, null, p),
          el('span', { text: p.name })
        ]));
      });
      card.appendChild(grid);
      if (showForce) {
        card.appendChild(el('p', { class: 'mlt-ready-forcehint', text: 'Someone not responding? You can start without them.' }));
        card.appendChild(el('button', { class: 'ghost', text: 'Start anyway \u2192', onclick: finish }));
      } else {
        card.appendChild(el('p', { class: 'tiny', text: 'Starting automatically once everyone\u2019s ready.' }));
      }
      overlay.innerHTML = '';
      overlay.appendChild(card);
    }

    bus.on(function (m) { onMsg(m); });
    function announce() { try { bus.send({ t: 'brief', slug: slug, mode: mode, nonce: nonce }); } catch (e) {} }
    announce();
    announceTimer = setInterval(announce, BRIEF_REANNOUNCE_MS);
    drawTimer = setInterval(draw, 900);
    graceTimer = setTimeout(function () { showForce = true; draw(); }, BRIEF_GRACE_MS);
    draw();
    if (allReady()) finish(); /* e.g. a one-human + all-bots room */
  }

  /* Player side — call once, right after bus.on(onMessage). Listens for
     the host's 'brief' announce and responds exactly once per nonce:
     shows the rules card (sending 'ready' when tapped), or — if this
     device has already seen this exact game BRIEF_SKIP_AFTER+ times and
     the host hasn't forced it on — sends 'ready' immediately with no
     card at all. Also watches for the real game actually starting (any
     'state' message whose phase has left 'lobby') so a card left open
     because the host force-started without this player never lingers. */
  function briefAttach(bus, me, slug) {
    if (!bus || !me) return;
    var lastNonce = null;
    var modal = null;
    function closeModal() { if (modal && modal.parentNode) modal.parentNode.removeChild(modal); modal = null; }
    function sendReady(nonce) { try { bus.send({ t: 'ready', from: me.id, nonce: nonce }); } catch (e) {} }
    bus.on(function (m) {
      if (!m) return;
      if (m.t === 'brief' && m.slug === slug && m.nonce && m.nonce !== lastNonce) {
        lastNonce = m.nonce;
        var n = bumpBriefPlayCount(slug);
        var shouldShow = m.mode === 'always' || (m.mode !== 'off' && n <= BRIEF_SKIP_AFTER);
        if (!shouldShow) { sendReady(m.nonce); return; }
        closeModal();
        var copy = briefCopy(slug);
        var info = gameInfo(slug);
        var list = el('ul', { class: 'mlt-brief-rules' });
        copy.rules.forEach(function (line) { list.appendChild(el('li', { text: line })); });
        var nonce = m.nonce;
        var btn = el('button', { class: 'big', text: '\u2713 I\u2019m ready' });
        btn.addEventListener('click', function () { btn.disabled = true; sendReady(nonce); closeModal(); });
        modal = el('div', { class: 'mlt-brief-overlay', id: 'mltBriefModal' }, [
          el('div', { class: 'mlt-brief-card' }, [
            el('div', { class: 'mlt-brief-emoji', text: (info && info.emoji) || '\ud83c\udfae' }),
            el('h2', { text: (info && info.name) || slug }),
            list,
            btn
          ])
        ]);
        document.body.appendChild(modal);
      } else if (m.t === 'state' && m.s && m.s.phase && m.s.phase !== 'lobby' && modal) {
        closeModal();
      }
    });
  }

  global.MLT = global.MLT || {};
  Object.assign(global.MLT, {
    $: $, $$: $$, el: el, colorFor: colorFor, initials: initials,
    avatar: avatar, show: show, toast: toast, wireStatus: wireStatus,
    uid: uid, store: store, confetti: confetti, countUp: countUp, reduced: reduced,
    screenShake: screenShake, flashBurst: flashBurst, portalTo: portalTo,
    GAMES: GAMES, gameInfo: gameInfo, shuffleGames: shuffleGames, fitFor: fitFor, recommendForCount: recommendForCount,
    dirLookupTopic: dirLookupTopic, dirPubTopic: dirPubTopic,
    announceRoom: announceRoom, clearRoomAnnounce: clearRoomAnnounce, DIR_STALE_MS: DIR_STALE_MS,
    renderPlaylistCTA: renderPlaylistCTA, handleAdvance: handleAdvance,
    handleLobbyPoll: handleLobbyPoll, renderNightRecap: renderNightRecap,
    avatarPref: avatarPref, setAvatarPref: setAvatarPref, mountAvatarPicker: mountAvatarPicker,
    PALETTES: PALETTES, paletteInfo: paletteInfo, themePref: themePref,
    applyTheme: applyTheme, setThemePref: setThemePref, mountThemeToggle: mountThemeToggle,
    createBroadcaster: createBroadcaster, renderPodium: renderPodium,
    touchPresence: touchPresence, isPlayerActive: isPlayerActive, activePlayers: activePlayers,
    startHeartbeat: startHeartbeat, watchHostLiveness: watchHostLiveness,
    TESTER_CODE: TESTER_CODE, parseTesterCode: parseTesterCode, makeBotPlayer: makeBotPlayer,
    enterTesterMode: enterTesterMode, startBotLoop: startBotLoop, markTesterBadge: markTesterBadge,
    clearTesterBadge: clearTesterBadge, exitTesterMode: exitTesterMode,
    Briefing: {
      copy: briefCopy, mode: briefMode, setMode: setBriefMode,
      playCount: briefPlayCount, hostGate: briefHostGate, attach: briefAttach,
      SKIP_AFTER: BRIEF_SKIP_AFTER
    }
  });

  /* Self-mounting: ui.js loads at the end of <body> on every page (host,
     player, and the hub), so the DOM it needs is already there — no
     per-page wiring required for either the theme toggle or, on a join
     screen specifically, the avatar picker. */
  applyTheme(themePref());
  mountThemeToggle();
  if (document.getElementById('name') && document.getElementById('code')) {
    mountAvatarPicker('name');
  }
})(window);
