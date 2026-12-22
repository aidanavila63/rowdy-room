/* Breach's puzzle content — shared between the presenter (which generates
 * instances and validates the action-holder's answer) and the player pages
 * (which just need the same symbol palette to render the dial puzzle the
 * same way on both the clue side and the action side).
 *
 * Every puzzle type follows the same shape on purpose: the ACTION side sees
 * a concrete, randomly-generated STATE (the wires, the dials' starting
 * spin) that only they can act on, and the CLUE side sees an abstract RULE
 * or TARGET that only they know — neither phone has enough information
 * alone, which is the entire point. The host is the only one who ever sees
 * both halves, purely to validate the answer.
 */
(function (global) {
  var WIRE_COLORS = ['red', 'blue', 'yellow', 'green', 'white', 'black'];
  var DIAL_SYMBOLS = ['🔺', '🔷', '⭐', '🔶', '🔻', '⚪'];
  var LASER_COLORS = ['red', 'green', 'blue', 'amber'];

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function randInt(n) { return Math.floor(Math.random() * n); }

  /* ------------------------------------------------------------------ */
  /* Wire Cutters — action side sees the wire colors; clue side sees one   */
  /* of a handful of fixed rules that deterministically picks a wire out   */
  /* of ANY layout, once someone reads the layout out loud.                */
  /* ------------------------------------------------------------------ */
  var WIRE_RULES = [
    {
      id: 'firstRedElseLast',
      text: "Cut the first RED wire. If there's no red wire at all, cut the last wire.",
      solve: function (wires) {
        var i = wires.indexOf('red');
        return i >= 0 ? i : wires.length - 1;
      }
    },
    {
      id: 'secondBlueElseAfterYellow',
      text: "If there are two or more BLUE wires, cut the second blue wire. Otherwise, cut the wire immediately after the first YELLOW wire (wrapping to the first wire if yellow is last). If there's no yellow wire either, cut the first wire.",
      solve: function (wires) {
        var blues = [];
        wires.forEach(function (c, i) { if (c === 'blue') blues.push(i); });
        if (blues.length >= 2) return blues[1];
        var y = wires.indexOf('yellow');
        if (y >= 0) return (y + 1) % wires.length;
        return 0;
      }
    },
    {
      id: 'middleByParity',
      text: 'Count the wires. If the count is even, cut the wire at position (count ÷ 2), counting from 1. If the count is odd, cut the exact middle wire.',
      solve: function (wires) {
        var n = wires.length;
        return (n % 2 === 0) ? (n / 2 - 1) : Math.floor(n / 2);
      }
    },
    {
      id: 'lastOfRarestColor',
      text: 'Find the color that shows up exactly once and cut that wire. If every color shows up more than once, cut the first wire.',
      solve: function (wires) {
        var counts = {};
        wires.forEach(function (c) { counts[c] = (counts[c] || 0) + 1; });
        for (var i = 0; i < wires.length; i++) if (counts[wires[i]] === 1) return i;
        return 0;
      }
    }
  ];

  function ruleById(id) {
    for (var i = 0; i < WIRE_RULES.length; i++) if (WIRE_RULES[i].id === id) return WIRE_RULES[i];
    return WIRE_RULES[0];
  }

  function makeWirePuzzle(n) {
    var wires = [];
    for (var i = 0; i < n; i++) wires.push(pick(WIRE_COLORS));
    var rule = pick(WIRE_RULES);
    return {
      type: 'wires',
      action: { wires: wires },
      clue: { ruleText: rule.text },
      meta: { ruleId: rule.id }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Laser Grid — action side sees a row of beams, each with a COLOR and a */
  /* brightness LEVEL (1-3); clue side has a rule that reasons over both    */
  /* attributes at once, which is what sets it apart from Wire Cutters.     */
  /* ------------------------------------------------------------------ */
  var LASER_RULES = [
    {
      id: 'firstBrightRedElseDimmest',
      text: "Cut the first RED beam that isn't on its dimmest setting. If there's no such beam, cut the dimmest beam overall (the first one, if there's a tie).",
      solve: function (beams) {
        for (var i = 0; i < beams.length; i++) if (beams[i].color === 'red' && beams[i].level > 1) return i;
        var min = Math.min.apply(null, beams.map(function (b) { return b.level; }));
        for (i = 0; i < beams.length; i++) if (beams[i].level === min) return i;
        return 0;
      }
    },
    {
      id: 'secondBrightestElseFirst',
      text: 'Find every beam at full BRIGHTNESS (the highest setting). Cut the second one you count left to right. If fewer than two are at full brightness, cut the first beam.',
      solve: function (beams) {
        var bright = [];
        beams.forEach(function (b, i) { if (b.level === 3) bright.push(i); });
        return bright.length >= 2 ? bright[1] : 0;
      }
    },
    {
      id: 'parityByLevelSum',
      text: "Add up every beam's brightness level. If the total is even, cut the first beam. If it's odd, cut the last beam.",
      solve: function (beams) {
        var sum = beams.reduce(function (s, b) { return s + b.level; }, 0);
        return (sum % 2 === 0) ? 0 : beams.length - 1;
      }
    },
    {
      id: 'rarestColorBeam',
      text: 'Find the beam whose COLOR appears exactly once. Cut that one. If every color repeats, cut the dimmest beam (the first one, if there\u2019s a tie).',
      solve: function (beams) {
        var counts = {};
        beams.forEach(function (b) { counts[b.color] = (counts[b.color] || 0) + 1; });
        for (var i = 0; i < beams.length; i++) if (counts[beams[i].color] === 1) return i;
        var min = Math.min.apply(null, beams.map(function (b) { return b.level; }));
        for (i = 0; i < beams.length; i++) if (beams[i].level === min) return i;
        return 0;
      }
    }
  ];
  function laserRuleById(id) {
    for (var i = 0; i < LASER_RULES.length; i++) if (LASER_RULES[i].id === id) return LASER_RULES[i];
    return LASER_RULES[0];
  }
  function makeLaserPuzzle(n) {
    var beams = [];
    for (var i = 0; i < n; i++) beams.push({ color: pick(LASER_COLORS), level: 1 + randInt(3) });
    var rule = pick(LASER_RULES);
    return {
      type: 'lasers',
      action: { beams: beams },
      clue: { ruleText: rule.text },
      meta: { ruleId: rule.id }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Pressure Plates — action side sees N plates each weighted with a      */
  /* distinct number; clue side just knows the direction (lightest-first   */
  /* or heaviest-first) and has to relay the whole stepping order, so the   */
  /* action side's answer is a full sequence rather than a single index.    */
  /* ------------------------------------------------------------------ */
  function platesCorrectOrder(weights, direction) {
    var idx = weights.map(function (w, i) { return i; });
    idx.sort(function (a, b) { return direction === 'asc' ? weights[a] - weights[b] : weights[b] - weights[a]; });
    return idx;
  }
  function makePlatePuzzle(n) {
    var weights = [];
    while (weights.length < n) {
      var w = 1 + randInt(9);
      if (weights.indexOf(w) === -1) weights.push(w);
    }
    var direction = Math.random() < 0.5 ? 'asc' : 'desc';
    var text = direction === 'asc'
      ? 'Press the plates in order from LIGHTEST to HEAVIEST, one at a time.'
      : 'Press the plates in order from HEAVIEST to LIGHTEST, one at a time.';
    return {
      type: 'plates',
      action: { weights: weights },
      clue: { direction: direction, ruleText: text },
      meta: { direction: direction }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Symbol Dial — action side has 3 dials starting at a random symbol    */
  /* each; clue side just has the target pattern and has to talk their    */
  /* partner into matching it completely blind.                          */
  /* ------------------------------------------------------------------ */
  function makeDialPuzzle(n) {
    n = n || 3;
    var start = [], target = [];
    for (var i = 0; i < n; i++) start.push(randInt(DIAL_SYMBOLS.length));
    for (i = 0; i < n; i++) target.push(randInt(DIAL_SYMBOLS.length));
    /* guarantee there's actually something to solve */
    var same = true;
    for (i = 0; i < n; i++) if (start[i] !== target[i]) same = false;
    if (same) target[0] = (target[0] + 1) % DIAL_SYMBOLS.length;
    return {
      type: 'dials',
      action: { start: start, symbols: DIAL_SYMBOLS },
      clue: { target: target, symbols: DIAL_SYMBOLS },
      meta: { target: target }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Keypad Riddle — clue side is handed the code outright and has to     */
  /* relay it digit by digit while the action side, who can't see it,     */
  /* types it in under pressure.                                         */
  /* ------------------------------------------------------------------ */
  function makeKeypadPuzzle(len) {
    len = len || 4;
    var code = '';
    for (var i = 0; i < len; i++) code += String(randInt(10));
    return {
      type: 'keypad',
      action: { length: len },
      clue: { code: code },
      meta: { code: code }
    };
  }

  /* Pure, re-computable validation — takes only serializable data (what's
     already sitting in G.current after a save/reload), never a closure, so
     a mid-mission presenter refresh can still check an answer correctly. */
  function solve(type, meta, action, answer) {
    if (type === 'wires') return answer === ruleById(meta.ruleId).solve(action.wires);
    if (type === 'dials') {
      var t = meta.target;
      for (var i = 0; i < t.length; i++) if (answer[i] !== t[i]) return false;
      return true;
    }
    if (type === 'keypad') return String(answer) === meta.code;
    if (type === 'lasers') return answer === laserRuleById(meta.ruleId).solve(action.beams);
    if (type === 'plates') {
      var order = platesCorrectOrder(action.weights, meta.direction);
      if (!answer || answer.length !== order.length) return false;
      for (var j = 0; j < order.length; j++) if (answer[j] !== order[j]) return false;
      return true;
    }
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* Maps — the same asymmetric puzzle engine, reskinned at a few fixed    */
  /* difficulty tiers (puzzle count + seconds per puzzle). Picking a map   */
  /* is the only thing that changes about a run; the puzzles themselves   */
  /* are generated exactly the same way at every tier.                    */
  /* ------------------------------------------------------------------ */
  var MAPS = [
    { id: 'gallery', name: 'The Gallery Heist', difficulty: 'Easy', puzzleCount: 4, secondsPerPuzzle: 65,
      blurb: 'A quiet after-hours gallery. Fewer puzzles, plenty of time to talk each one through.' },
    { id: 'vault', name: 'The Vault', difficulty: 'Standard', puzzleCount: 6, secondsPerPuzzle: 50,
      blurb: 'The classic run — six puzzles deep, and the clock doesn\u2019t wait around.' },
    { id: 'mainframe', name: 'The Mainframe', difficulty: 'Hard', puzzleCount: 8, secondsPerPuzzle: 42,
      blurb: 'Deeper into the building, less time per puzzle, no room left for fumbling.' },
    { id: 'lockdown', name: 'Lockdown', difficulty: 'Brutal', puzzleCount: 10, secondsPerPuzzle: 36,
      blurb: 'Every system in the building is working against you. For crews who\u2019ve already cleared the rest.' }
  ];
  function mapById(id) {
    for (var i = 0; i < MAPS.length; i++) if (MAPS[i].id === id) return MAPS[i];
    return MAPS[1];
  }

  var MAKERS = { wires: makeWirePuzzle, dials: makeDialPuzzle, keypad: makeKeypadPuzzle, lasers: makeLaserPuzzle, plates: makePlatePuzzle };

  /* A bag of puzzle types, reshuffled whenever it runs out, that avoids
     repeating the same type twice in a row across a reshuffle boundary. */
  function makeTypeBag() {
    var bag = [], lastType = null;
    function refill() {
      var types = ['wires', 'wires', 'dials', 'dials', 'keypad', 'keypad'];
      for (var i = types.length - 1; i > 0; i--) {
        var j = randInt(i + 1);
        var t = types[i]; types[i] = types[j]; types[j] = t;
      }
      if (lastType && types[0] === lastType && types.length > 1) {
        var t2 = types[0]; types[0] = types[1]; types[1] = t2;
      }
      bag = types;
    }
    return {
      next: function () {
        if (!bag.length) refill();
        var t = bag.shift();
        lastType = t;
        return t;
      }
    };
  }

  /* n scales the wire count with how far into the mission the room is, so
     later puzzles are a little harder. An explicit `size` (used by Vault
     Run's map/tier system) overrides that default scaling for any type. */
  function makePuzzle(type, puzzleIndex, size) {
    if (type === 'wires') return makeWirePuzzle(size || Math.min(5 + Math.floor(puzzleIndex / 2), 8));
    if (type === 'lasers') return makeLaserPuzzle(size || 4);
    if (type === 'plates') return makePlatePuzzle(size || 4);
    if (type === 'dials') return makeDialPuzzle(size);
    if (type === 'keypad') return makeKeypadPuzzle(size);
    return MAKERS[type]();
  }

  global.MLT = global.MLT || {};
  global.MLT.Breach = {
    WIRE_COLORS: WIRE_COLORS,
    DIAL_SYMBOLS: DIAL_SYMBOLS,
    LASER_COLORS: LASER_COLORS,
    MAPS: MAPS, mapById: mapById,
    makeTypeBag: makeTypeBag,
    makePuzzle: makePuzzle,
    solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
