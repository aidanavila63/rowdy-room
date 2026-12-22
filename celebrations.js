/* Per-game win-moment celebrations. Where MLT.confetti() (in ui.js) is the
 * one-size-fits-all party-popper used for ordinary round wins throughout a
 * game, MLT.Celebrate holds one distinct, theme-matched finale per game —
 * its own particle species or shape, its own color story, its own motion,
 * and its own sound (composed from audio.js's existing synth primitives,
 * so nothing here needs a sample file) — fired once, on that game's own
 * final screen. Every effect respects prefers-reduced-motion the same way
 * MLT.confetti does, and every DOM node it creates removes itself.
 */
(function (global) {
  var MLT = global.MLT = global.MLT || {};

  function reduced() { return MLT.reduced; }
  function sfx(name) { try { if (MLT.audio) MLT.audio.sfx(name); } catch (e) {} }
  function el(tag, attrs, kids) { return MLT.el(tag, attrs, kids); }

  /* ------------------------------------------------------------------ */
  /* shared low-level building blocks                                    */
  /* ------------------------------------------------------------------ */

  /* One canvas, reused by every particle-based effect below (separate from
     ui.js's own #confetti canvas so an in-flight round-win confetti burst
     never gets wiped out by a finale effect starting on top of it). */
  function fxCanvas() {
    var cv = document.getElementById('mltFX2');
    if (!cv) {
      cv = el('canvas', { id: 'mltFX2' });
      cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998;';
      document.body.appendChild(cv);
    }
    cv.width = window.innerWidth;
    cv.height = window.innerHeight;
    return cv;
  }

  /* Runs `step`+`draw` over `bits` every frame for `dur`ms, then clears. */
  function runField(bits, step, draw, dur) {
    if (reduced()) return;
    var cv = fxCanvas();
    var ctx = cv.getContext('2d');
    var w = cv.width, h = cv.height;
    var end = performance.now() + (dur || 2400);
    (function frame(t) {
      ctx.clearRect(0, 0, w, h);
      bits.forEach(function (b) { step(b, w, h); draw(ctx, b); });
      if (t < end) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    })(performance.now());
  }

  /* Coins — heavy, glinting, piles up under gravity with a floor bounce.
     Used for Vault Run's cash rain. */
  function coinRain(colors, n) {
    var w = window.innerWidth, h = window.innerHeight;
    var bits = [];
    for (var i = 0; i < (n || 110); i++) {
      bits.push({
        x: Math.random() * w, y: -20 - Math.random() * h,
        vy: 3 + Math.random() * 3, vx: (Math.random() - 0.5) * 1.2,
        r: 7 + Math.random() * 6, spin: Math.random() * Math.PI, vspin: (Math.random() - 0.5) * 0.3,
        floor: h - 10 - Math.random() * 40, settled: false,
        c: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    runField(bits,
      function (b) {
        if (b.settled) return;
        b.y += b.vy; b.x += b.vx; b.spin += b.vspin;
        if (b.y >= b.floor) { b.y = b.floor; b.vy *= -0.35; b.settled = Math.abs(b.vy) < 0.6; }
        else b.vy += 0.22;
      },
      function (ctx, b) {
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.spin);
        ctx.fillStyle = b.c; ctx.beginPath(); ctx.ellipse(0, 0, b.r, b.r * 0.78, 0, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.restore();
      }, 3200);
  }

  /* Embers/sparks rising and guttering out — Would You Rather's flame. */
  function emberRise(colors, n) {
    var w = window.innerWidth, h = window.innerHeight;
    var bits = [];
    for (var i = 0; i < (n || 70); i++) {
      bits.push({
        x: w * 0.5 + (Math.random() - 0.5) * w * 0.7, y: h + Math.random() * 60,
        vy: -(1.4 + Math.random() * 2.4), vx: (Math.random() - 0.5) * 0.8,
        life: 1, decay: 0.006 + Math.random() * 0.01,
        r: 2 + Math.random() * 3.5, c: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    runField(bits,
      function (b) { b.y += b.vy; b.x += b.vx + Math.sin(b.y * 0.02) * 0.6; b.life -= b.decay; },
      function (ctx, b) {
        if (b.life <= 0) return;
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * b.life, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }, 2600);
  }

  /* Paint-splatter blobs flung outward from center — Doodle Chain. */
  function paintSplat(colors, n) {
    var w = window.innerWidth, h = window.innerHeight, cx = w / 2, cy = h * 0.4;
    var bits = [];
    for (var i = 0; i < (n || 55); i++) {
      var a = Math.random() * Math.PI * 2, s = 3 + Math.random() * 9;
      bits.push({
        x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        r: 5 + Math.random() * 10, life: 1, c: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    runField(bits,
      function (b) { b.x += b.vx; b.y += b.vy; b.vx *= 0.93; b.vy *= 0.93; b.vy += 0.15; b.life -= 0.012; },
      function (ctx, b) {
        if (b.life <= 0) return;
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }, 1800);
  }

  /* Electric sparks jittering outward along jagged little arcs — Taboo
     Chain's buzzer zap. */
  function sparkArc(colors, n) {
    var w = window.innerWidth, h = window.innerHeight, cx = w / 2, cy = h * 0.38;
    var bits = [];
    for (var i = 0; i < (n || 26); i++) {
      var a = Math.random() * Math.PI * 2;
      bits.push({
        x: cx, y: cy, a: a, len: 0, maxLen: 60 + Math.random() * 140,
        jitter: 0, c: colors[Math.floor(Math.random() * colors.length)]
      });
    }
    runField(bits,
      function (b) { b.len = Math.min(b.maxLen, b.len + 14); b.jitter = (Math.random() - 0.5) * 18; },
      function (ctx, b) {
        var x2 = b.x + Math.cos(b.a) * b.len + b.jitter, y2 = b.y + Math.sin(b.a) * b.len + b.jitter;
        ctx.strokeStyle = b.c; ctx.lineWidth = 2; ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.globalAlpha = 1;
      }, 420);
  }

  /* Real staggered firework launches — a trail rocket that climbs then
     detonates into a radial spark burst. Hanabi Night's own name, for
     real, not just a themed confetti color. */
  function fireworks(colorSets) {
    if (reduced()) return;
    var cv = fxCanvas();
    var ctx = cv.getContext('2d');
    var w = cv.width, h = cv.height;
    var rockets = [];
    var bursts = [];
    function launch(delay) {
      setTimeout(function () {
        var x = w * (0.2 + Math.random() * 0.6);
        rockets.push({ x: x, y: h + 10, vy: -(9 + Math.random() * 3), targetY: h * (0.18 + Math.random() * 0.28), c: colorSets[Math.floor(Math.random() * colorSets.length)] });
      }, delay);
    }
    for (var i = 0; i < 6; i++) launch(i * 260);
    var end = performance.now() + 3600;
    (function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (var i = rockets.length - 1; i >= 0; i--) {
        var r = rockets[i];
        r.y += r.vy;
        ctx.strokeStyle = r.c; ctx.lineWidth = 2; ctx.globalAlpha = 0.8;
        ctx.beginPath(); ctx.moveTo(r.x, r.y); ctx.lineTo(r.x, r.y - r.vy * 1.4); ctx.stroke();
        ctx.globalAlpha = 1;
        if (r.y <= r.targetY) {
          var n = 46;
          for (var k = 0; k < n; k++) {
            var a = (k / n) * Math.PI * 2;
            var s = 2.6 + Math.random() * 2.6;
            bursts.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: r.c });
          }
          rockets.splice(i, 1);
          sfx('fireworkPop');
        }
      }
      for (var j = bursts.length - 1; j >= 0; j--) {
        var b = bursts[j];
        b.x += b.vx; b.y += b.vy; b.vy += 0.045; b.vx *= 0.985; b.life -= 0.016;
        if (b.life <= 0) { bursts.splice(j, 1); continue; }
        ctx.globalAlpha = Math.max(0, b.life);
        ctx.fillStyle = b.c; ctx.beginPath(); ctx.arc(b.x, b.y, 2.4, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (t < end || rockets.length || bursts.length) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    })(performance.now());
  }

  /* A radial "radar ping" — one or more rings expanding and fading from a
     point. Shared by Confidently Wrong (sharp/fast), Wavelength Sync
     (slow/smooth), and Tier List Live's trophy glow. */
  function ringPulse(color, opts) {
    if (reduced()) return;
    opts = opts || {};
    var n = opts.rings || 3, spacing = opts.spacing || 160, speed = opts.speed || 6.5, dur = opts.dur || 1500;
    var cv = fxCanvas();
    var ctx = cv.getContext('2d');
    var w = cv.width, h = cv.height, cx = w / 2, cy = opts.cy || h * 0.42;
    var start = performance.now();
    var end = start + dur;
    (function frame(t) {
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < n; i++) {
        var local = (t - start) - i * spacing;
        if (local < 0) continue;
        var r = local * (speed / 60) * 16;
        var life = Math.max(0, 1 - local / (dur - i * spacing * 0.4));
        if (life <= 0) continue;
        ctx.globalAlpha = life * 0.8;
        ctx.strokeStyle = color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (t < end) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, w, h);
    })(performance.now());
  }

  /* A big ink-stamp slamming down onto the screen at a slight angle, then
     fading. Shared by Two Truths (verdict), Fibbers' Court (gavel verdict)
     and Alibi (case closed) — each with its own text, color and sound. */
  function stampSlam(text, color) {
    if (reduced()) return;
    var old = document.getElementById('mltStamp'); if (old) old.remove();
    var node = el('div', { class: 'mlt-stamp', id: 'mltStamp', text: text, style: 'color:' + color + ';border-color:' + color + ';' });
    document.body.appendChild(node);
    void node.offsetWidth;
    node.classList.add('mlt-stamp-go');
    setTimeout(function () { node.remove(); }, 2200);
  }

  /* Monospace text typing itself out, terminal-style — Breach's unlock. */
  function typeOut(text, color) {
    if (reduced()) { return; }
    var old = document.getElementById('mltTerm'); if (old) old.remove();
    var node = el('div', { class: 'mlt-term', id: 'mltTerm', style: 'color:' + color + ';border-color:' + color + ';' });
    document.body.appendChild(node);
    void node.offsetWidth;
    node.classList.add('mlt-term-go');
    var i = 0;
    var iv = setInterval(function () {
      node.textContent = text.slice(0, i) + (i < text.length ? '▋' : '');
      i++;
      if (i > text.length) { clearInterval(iv); setTimeout(function () { node.classList.add('mlt-term-out'); setTimeout(function () { node.remove(); }, 500); }, 900); }
    }, 38);
  }

  /* Two colored light-bars sweeping back and forth across the screen —
     Alibi's interrogation-room flashers. */
  function lightSweep(colorA, colorB) {
    if (reduced()) return;
    var old = document.getElementById('mltSweep'); if (old) old.remove();
    var node = el('div', { class: 'mlt-sweep', id: 'mltSweep' }, [
      el('div', { class: 'mlt-sweep-bar a', style: 'background:' + colorA + ';' }),
      el('div', { class: 'mlt-sweep-bar b', style: 'background:' + colorB + ';' })
    ]);
    document.body.appendChild(node);
    setTimeout(function () { node.remove(); }, 2000);
  }

  /* A row of dots lighting up one at a time, like string lights, finishing
     on a held warm glow — Hometown Trivia. */
  function stringLights(n, color) {
    if (reduced()) return;
    var old = document.getElementById('mltLights'); if (old) old.remove();
    var row = el('div', { class: 'mlt-lights', id: 'mltLights' });
    for (var i = 0; i < n; i++) {
      var dot = el('span', { class: 'mlt-light-dot', style: 'background:' + color + ';animation-delay:' + (i * 90) + 'ms;color:' + color + ';' });
      row.appendChild(dot);
    }
    document.body.appendChild(row);
    setTimeout(function () { row.remove(); }, 2600);
  }

  /* A small flag climbing a pole then planting with a flutter — Hill to
     Die On's summit. Also drifts a few snow/petal particles down. */
  function flagPlant(color) {
    if (reduced()) return;
    var old = document.getElementById('mltFlag'); if (old) old.remove();
    var node = el('div', { class: 'mlt-flagwrap', id: 'mltFlag' }, [
      el('div', { class: 'mlt-flagpole' }),
      el('div', { class: 'mlt-flag', style: 'background:' + color + ';' })
    ]);
    document.body.appendChild(node);
    setTimeout(function () { node.remove(); }, 2800);
    var w = window.innerWidth, h = window.innerHeight;
    var bits = [];
    for (var i = 0; i < 46; i++) bits.push({ x: Math.random() * w, y: -20 - Math.random() * h * 0.6, vy: 0.6 + Math.random() * 1.1, vx: (Math.random() - 0.5) * 0.6, r: 2 + Math.random() * 3 });
    runField(bits, function (b) { b.y += b.vy; b.x += b.vx + Math.sin(b.y * 0.02); },
      function (ctx, b) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill(); }, 2800);
  }

  /* A trophy glyph rising from offscreen with a ring-pulse behind it —
     Tier List Live's final ranking reveal. */
  function trophyRise(color) {
    if (reduced()) return;
    var old = document.getElementById('mltTrophy'); if (old) old.remove();
    var node = el('div', { class: 'mlt-trophy', id: 'mltTrophy', text: '🏆' });
    document.body.appendChild(node);
    ringPulse(color, { rings: 2, spacing: 220, dur: 1300, cy: window.innerHeight * 0.46 });
    setTimeout(function () { node.remove(); }, 2600);
  }

  /* A gavel swinging down and striking, with a screen-shake landing —
     Fibbers' Court verdict. */
  function gavelBang() {
    if (reduced()) { MLT.screenShake && MLT.screenShake(); return; }
    var old = document.getElementById('mltGavel'); if (old) old.remove();
    var node = el('div', { class: 'mlt-gavelwrap', id: 'mltGavel' }, [
      el('div', { class: 'mlt-gavel', text: '🔨' })
    ]);
    document.body.appendChild(node);
    setTimeout(function () { MLT.screenShake && MLT.screenShake(); }, 420);
    setTimeout(function () { node.remove(); }, 1700);
  }

  /* A dark vignette iris-opening from the center to reveal what's behind
     it — Secret Saboteur's unmasking. */
  function irisReveal() {
    if (reduced()) return;
    var old = document.getElementById('mltIris'); if (old) old.remove();
    var node = el('div', { class: 'mlt-iris', id: 'mltIris' });
    document.body.appendChild(node);
    void node.offsetWidth;
    node.classList.add('mlt-iris-go');
    setTimeout(function () { node.remove(); }, 1900);
  }

  /* Two vault-style doors sliding open outward from the center seam —
     Vault Run. */
  function doorSwing(color) {
    if (reduced()) return;
    var old = document.getElementById('mltDoors'); if (old) old.remove();
    var node = el('div', { class: 'mlt-doors', id: 'mltDoors' }, [
      el('div', { class: 'mlt-door l', style: 'background:' + color + ';' }),
      el('div', { class: 'mlt-door r', style: 'background:' + color + ';' })
    ]);
    document.body.appendChild(node);
    void node.offsetWidth;
    node.classList.add('mlt-doors-go');
    setTimeout(function () { node.remove(); }, 1500);
  }

  /* The winning side's block-stack settles tall and glowing while the
     other side visibly topples — Tower of Balance. winSide is 'l' or 'r'. */
  function towerStand(winSide, color) {
    if (reduced()) return;
    var old = document.getElementById('mltTowers'); if (old) old.remove();
    var node = el('div', { class: 'mlt-towers', id: 'mltTowers' }, [
      el('div', { class: 'mlt-tower ' + (winSide === 'l' ? 'win' : 'lose'), style: 'left:18%;' + (winSide === 'l' ? 'background:' + color + ';' : '') }),
      el('div', { class: 'mlt-tower ' + (winSide === 'r' ? 'win' : 'lose'), style: 'left:72%;' + (winSide === 'r' ? 'background:' + color + ';' : '') })
    ]);
    document.body.appendChild(node);
    setTimeout(function () { node.remove(); }, 2400);
  }

  /* An SVG squiggle that draws itself rapidly then fades — Speed Sketch
     and Group Brain's synapse-flash share the "line draws itself" idea but
     at very different speeds/shapes/colors, so they read as different. */
  function scribbleDraw(color, jagged) {
    if (reduced()) return;
    var old = document.getElementById('mltScribble'); if (old) old.remove();
    var w = window.innerWidth, h = window.innerHeight, cy = h * 0.4;
    var d = 'M ' + (w * 0.08) + ' ' + cy;
    var pts = jagged ? 9 : 5;
    for (var i = 1; i <= pts; i++) {
      var x = w * 0.08 + (w * 0.84) * (i / pts);
      var y = cy + (Math.random() - 0.5) * (jagged ? 140 : 70);
      d += ' L ' + x + ' ' + y;
    }
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('id', 'mltScribble');
    svg.setAttribute('class', 'mlt-scribble');
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke', color);
    document.body.appendChild(svg);
    svg.appendChild(path);
    var len = path.getTotalLength();
    path.style.strokeDasharray = len;
    path.style.strokeDashoffset = len;
    void path.getBoundingClientRect();
    path.style.transition = 'stroke-dashoffset ' + (jagged ? 0.5 : 0.8) + 's ease';
    path.style.strokeDashoffset = '0';
    setTimeout(function () { svg.remove(); }, 1800);
  }

  /* ------------------------------------------------------------------ */
  /* one distinct finale per game                                        */
  /* ------------------------------------------------------------------ */
  var Celebrate = {
    /* Most Likely To — a spotlight sweep settling on the winner, classic
       party-cam flash + confetti cannons (the shared confetti stays, but
       is now only one layer of this game's finale, not the whole thing). */
    mostLikelyTo: function () {
      lightSweep('rgba(34,230,255,0.18)', 'rgba(255,45,149,0.18)');
      MLT.flashBurst && MLT.flashBurst('#fff8d6');
      sfx('crown');
    },
    wouldYouRather: function () {
      emberRise(['#ff6a2d', '#ff2d2d', '#ffb23f'], 80);
      MLT.flashBurst && MLT.flashBurst('#ff5a1f');
      sfx('flameWhoosh');
    },
    twoTruths: function () {
      scribbleDraw('#ff2d95', true);
      setTimeout(function () { stampSlam('BUSTED!', '#ff2d95'); sfx('stampThud'); }, 550);
    },
    hillToDieOn: function () {
      flagPlant('#3dff9e');
      sfx('winner');
    },
    hometownTrivia: function () {
      stringLights(9, '#ffd23f');
      sfx('stringChime');
    },
    confidentlyWrong: function () {
      ringPulse('#ffd23f', { rings: 3, spacing: 90, speed: 10, dur: 900 });
      MLT.screenShake && MLT.screenShake();
      sfx('lockin');
    },
    groupBrain: function () {
      scribbleDraw('#9d6bff', false);
      ringPulse('#9d6bff', { rings: 2, spacing: 260, dur: 1200 });
      sfx('synapsePulse');
    },
    doodleChain: function () {
      paintSplat(['#22e6ff', '#ff2d95', '#ffd23f', '#b6ff3b'], 60);
      sfx('paintSplash');
    },
    speedSketch: function () {
      scribbleDraw('#22e6ff', true);
      sfx('pick');
    },
    tabooChain: function () {
      sparkArc(['#fff8d6', '#22e6ff'], 28);
      MLT.flashBurst && MLT.flashBurst('#bdeaff');
      sfx('zapBuzz');
    },
    fibbersCourt: function () {
      gavelBang();
      setTimeout(function () { stampSlam('GUILTY', '#ffd23f'); }, 420);
      sfx('gavelThud');
    },
    tierListLive: function () {
      trophyRise('#ffd23f');
      sfx('trophyFanfare');
    },
    alibi: function () {
      lightSweep('rgba(255,45,45,0.22)', 'rgba(45,120,255,0.22)');
      setTimeout(function () { stampSlam('CASE CLOSED', '#ff2d2d'); }, 500);
      sfx('siren');
    },
    breach: function (ok) {
      typeOut(ok === false ? 'ACCESS DENIED' : 'ACCESS GRANTED', ok === false ? '#ff2d95' : '#3dff9e');
      sfx(ok === false ? 'buzz' : 'terminalUnlock');
    },
    vaultRun: function (ok) {
      if (ok) {
        doorSwing('#ffd23f');
        setTimeout(function () { coinRain(['#ffd23f', '#f4b400', '#fff2b0'], 120); }, 250);
        sfx('coinCascade');
      } else {
        MLT.screenShake && MLT.screenShake();
        MLT.flashBurst && MLT.flashBurst('#ff2d2d');
        sfx('buzz');
      }
    },
    wavelength: function () {
      ringPulse('#22e6ff', { rings: 4, spacing: 200, speed: 5, dur: 1800 });
      sfx('radarPing');
    },
    hanabi: function () {
      fireworks(['#ff2d95', '#22e6ff', '#ffd23f', '#b6ff3b', '#9d6bff', '#ff8a3d']);
      sfx('crown');
    },
    saboteur: function () {
      irisReveal();
      sfx('reveal');
    },
    balance: function (winSide) {
      towerStand(winSide, '#22e6ff');
      sfx('towerThud');
    }
  };

  MLT.Celebrate = Celebrate;

  /* ------------------------------------------------------------------ */
  /* ambient / idle motion — the same effect primitives above, fired     */
  /* occasionally and faintly while a lobby sits waiting, instead of     */
  /* only once at the win moment. Reuses tested code rather than a       */
  /* second animation system per game.                                  */
  /* ------------------------------------------------------------------ */
  var AMBIENT = {
    'most-likely-to': function () { lightSweep('rgba(34,230,255,0.07)', 'rgba(255,45,149,0.07)'); },
    'would-you-rather': function () { emberRise(['#ff6a2d', '#ff2d2d', '#ffb23f'], 16); },
    'two-truths': function () { scribbleDraw('rgba(255,45,149,0.4)', true); },
    'hill-to-die-on': function () { flagPlant('rgba(61,255,158,0.5)'); },
    'hometown-trivia': function () { stringLights(5, '#ffd23f'); },
    'confidently-wrong': function () { ringPulse('rgba(255,210,63,0.35)', { rings: 2, spacing: 140, speed: 4, dur: 1200 }); },
    'group-brain': function () { scribbleDraw('rgba(157,107,255,0.4)', false); },
    'doodle-chain': function () { paintSplat(['#22e6ff', '#ff2d95', '#ffd23f', '#b6ff3b'], 14); },
    'speed-sketch': function () { scribbleDraw('rgba(34,230,255,0.4)', true); },
    'taboo-chain': function () { sparkArc(['#fff8d6', '#22e6ff'], 10); },
    'fibbers-court': function () { ringPulse('rgba(157,107,255,0.3)', { rings: 2, spacing: 200, dur: 1300 }); },
    'tier-list-live': function () { ringPulse('rgba(255,210,63,0.3)', { rings: 2, spacing: 220, dur: 1300 }); },
    alibi: function () { lightSweep('rgba(255,45,45,0.08)', 'rgba(45,120,255,0.08)'); },
    breach: function () { ringPulse('rgba(61,255,158,0.3)', { rings: 2, spacing: 180, dur: 1100 }); },
    'vault-run': function () { ringPulse('rgba(255,210,63,0.3)', { rings: 2, spacing: 200, dur: 1200 }); },
    wavelength: function () { ringPulse('rgba(34,230,255,0.3)', { rings: 3, spacing: 220, speed: 4, dur: 1600 }); },
    hanabi: function () { ringPulse('rgba(255,210,63,0.25)', { rings: 1, spacing: 0, dur: 900 }); },
    saboteur: function () { lightSweep('rgba(255,45,45,0.05)', 'rgba(10,10,20,0.05)'); },
    balance: function () { ringPulse('rgba(34,230,255,0.25)', { rings: 2, spacing: 200, dur: 1200 }); }
  };
  var AMBIENT_EVERY = {
    'most-likely-to': 10000, 'would-you-rather': 7000, 'two-truths': 8000, 'hill-to-die-on': 14000,
    'hometown-trivia': 9000, 'confidently-wrong': 7000, 'group-brain': 8000, 'doodle-chain': 7000,
    'speed-sketch': 6000, 'taboo-chain': 5500, 'fibbers-court': 10000, 'tier-list-live': 9000,
    alibi: 8000, breach: 9000, 'vault-run': 9000, wavelength: 6000, hanabi: 11000, saboteur: 12000, balance: 10000
  };
  var ambientTimer = null;
  function ambientStop() {
    if (ambientTimer) { clearTimeout(ambientTimer); ambientTimer = null; }
  }
  function ambientStart(slug) {
    ambientStop();
    var fn = AMBIENT[slug];
    if (reduced() || !fn) return;
    var every = AMBIENT_EVERY[slug] || 9000;
    function tick() {
      try { fn(); } catch (e) {}
      ambientTimer = setTimeout(tick, every + (Math.random() * 1200 - 600));
    }
    ambientTimer = setTimeout(tick, 1800 + Math.random() * 1500);
  }
  MLT.Ambient = { start: ambientStart, stop: ambientStop };
})(typeof window !== 'undefined' ? window : globalThis);
