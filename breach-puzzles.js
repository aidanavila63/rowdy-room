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
  /* Symbol Dial — action side has 3 dials starting at a random symbol    */
  /* each; clue side just has the target pattern and has to talk their    */
  /* partner into matching it completely blind.                          */
  /* ------------------------------------------------------------------ */
  function makeDialPuzzle() {
    var n = 3;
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
  function makeKeypadPuzzle() {
    var code = '';
    for (var i = 0; i < 4; i++) code += String(randInt(10));
    return {
      type: 'keypad',
      action: { length: 4 },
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
    return false;
  }

  var MAKERS = { wires: makeWirePuzzle, dials: makeDialPuzzle, keypad: makeKeypadPuzzle };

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

  /* n scales the wire count (and could scale other types later) with how
     far into the mission the room is, so later puzzles are a little harder. */
  function makePuzzle(type, puzzleIndex) {
    if (type === 'wires') return makeWirePuzzle(Math.min(5 + Math.floor(puzzleIndex / 2), 8));
    return MAKERS[type]();
  }

  global.MLT = global.MLT || {};
  global.MLT.Breach = {
    WIRE_COLORS: WIRE_COLORS,
    DIAL_SYMBOLS: DIAL_SYMBOLS,
    makeTypeBag: makeTypeBag,
    makePuzzle: makePuzzle,
    solve: solve
  };
})(typeof window !== 'undefined' ? window : globalThis);
