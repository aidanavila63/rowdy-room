/* Vault Run's heist locations — 5 maps, each with its own pool of 10 named
 * obstacles (50 total) built on the 5 shared asymmetric puzzle mechanics
 * from breach-puzzles.js (wires, dials, keypad, lasers, plates). Picking a
 * map is purely a flavor/variety draw, not a difficulty dial — every map
 * uses the exact same tier-gating shape (3 obstacles unlocked from tier 1,
 * 3 more from tier 2, 2 more from tier 3, 2 more from tier 4) so no map is
 * objectively easier or harder than another; the round-tier system (see
 * TIERS in vr-presenter.js) is what actually scales the challenge.
 */
(function (global) {
  function o(id, name, type, minTier) { return { id: id, name: name, type: type, minTier: minTier }; }

  var MAPS = [
    {
      id: 'bank_vault', name: 'The Bank Vault', emoji: '🏦',
      blurb: 'Classic after-hours bank job — fuse boxes, deposit boxes, and a vault door that doesn\u2019t forgive mistakes.',
      obstacles: [
        o('bv1', 'Fuse Box Wires', 'wires', 1),
        o('bv2', 'Combination Dial Set', 'dials', 1),
        o('bv3', 'Deposit Box Keypad', 'keypad', 1),
        o('bv4', 'Motion Laser Corridor', 'lasers', 2),
        o('bv5', 'Floor Pressure Sensors', 'plates', 2),
        o('bv6', 'Backup Fuse Panel', 'wires', 2),
        o('bv7', 'Vault Door Dial Array', 'dials', 3),
        o('bv8', "Manager's Override Keypad", 'keypad', 3),
        o('bv9', 'Final Laser Curtain', 'lasers', 4),
        o('bv10', 'Timed Pressure Grid', 'plates', 4)
      ]
    },
    {
      id: 'temple', name: 'The Sunken Temple', emoji: '🗿',
      blurb: 'Deep jungle ruins, rigged by whoever buried the gold — torches, idols, and a floor that isn\u2019t as solid as it looks.',
      obstacles: [
        o('tm1', 'Torch-Lit Wire Snare', 'wires', 1),
        o('tm2', 'Idol Rotation Dials', 'dials', 1),
        o('tm3', 'Glyph Keypad', 'keypad', 1),
        o('tm4', 'Guardian Light Beams', 'lasers', 2),
        o('tm5', 'Loose Stone Floor', 'plates', 2),
        o('tm6', 'Root-Tangled Wires', 'wires', 2),
        o('tm7', 'Sacred Dial Ring', 'dials', 3),
        o('tm8', "Priest's Cipher Keypad", 'keypad', 3),
        o('tm9', 'Final Chamber Beams', 'lasers', 4),
        o('tm10', 'Collapsing Floor Plates', 'plates', 4)
      ]
    },
    {
      id: 'penthouse', name: 'The Penthouse', emoji: '🏙️',
      blurb: 'A private penthouse with a smart-home system and more cameras than sense — one wrong move and the whole floor lights up.',
      obstacles: [
        o('ph1', 'Smart-Home Wire Panel', 'wires', 1),
        o('ph2', 'Safe Dial Lock', 'dials', 1),
        o('ph3', 'Entry Keypad', 'keypad', 1),
        o('ph4', 'Balcony Laser Tripwire', 'lasers', 2),
        o('ph5', 'Living Room Pressure Mat', 'plates', 2),
        o('ph6', 'Server Closet Wires', 'wires', 2),
        o('ph7', 'Art Safe Dial', 'dials', 3),
        o('ph8', 'Panic Room Keypad', 'keypad', 3),
        o('ph9', 'Rooftop Laser Net', 'lasers', 4),
        o('ph10', 'Vault Closet Floor Plates', 'plates', 4)
      ]
    },
    {
      id: 'casino', name: 'The Casino Cage', emoji: '🎰',
      blurb: 'The cash cage behind the floor, after the lights go down — count rooms, chip racks, and an eye-in-the-sky that never blinks.',
      obstacles: [
        o('cs1', 'Slot Machine Wires', 'wires', 1),
        o('cs2', 'Cage Door Dials', 'dials', 1),
        o('cs3', 'Cashier Keypad', 'keypad', 1),
        o('cs4', 'Surveillance Laser Grid', 'lasers', 2),
        o('cs5', 'Count Room Floor Plates', 'plates', 2),
        o('cs6', 'Chip Rack Wires', 'wires', 2),
        o('cs7', "Manager's Dial Safe", 'dials', 3),
        o('cs8', 'Eye-in-the-Sky Keypad', 'keypad', 3),
        o('cs9', 'High-Roller Laser Vault', 'lasers', 4),
        o('cs10', 'Final Count Floor Plates', 'plates', 4)
      ]
    },
    {
      id: 'museum', name: 'The Midnight Museum', emoji: '🖼️',
      blurb: 'After the last tour of the day — glass cases, a gallery lit up like a trap, and a director\u2019s office worth saving for last.',
      obstacles: [
        o('ms1', 'Exhibit Case Wires', 'wires', 1),
        o('ms2', 'Display Dial Lock', 'dials', 1),
        o('ms3', 'Gallery Keypad', 'keypad', 1),
        o('ms4', 'Gallery Laser Beams', 'lasers', 2),
        o('ms5', 'Alarm Floor Plates', 'plates', 2),
        o('ms6', 'Archive Room Wires', 'wires', 2),
        o('ms7', "Curator's Dial Safe", 'dials', 3),
        o('ms8', "Director's Office Keypad", 'keypad', 3),
        o('ms9', 'Final Hall Laser Grid', 'lasers', 4),
        o('ms10', 'Vault Floor Plates', 'plates', 4)
      ]
    }
  ];

  function byId(id) {
    for (var i = 0; i < MAPS.length; i++) if (MAPS[i].id === id) return MAPS[i];
    return MAPS[0];
  }

  var TYPE_ICON = { wires: '🧵', dials: '🎛️', keypad: '🔢', lasers: '📡', plates: '🦶' };

  /* Difficulty scaling per obstacle type, keyed off the round's tier number
     (1-4, see tierNumFor in vr-presenter.js) rather than the raw puzzle
     index, since map/tier -- not position within the round -- is what
     should decide how big an obstacle gets. */
  function sizeFor(type, tierNum) {
    tierNum = Math.max(1, Math.min(4, tierNum || 1));
    if (type === 'wires') return 4 + tierNum;        // 5..8
    if (type === 'lasers') return 3 + tierNum;        // 4..7
    if (type === 'plates') return 3 + tierNum;        // 4..7
    if (type === 'dials') return tierNum >= 3 ? 4 : 3;
    if (type === 'keypad') return tierNum >= 3 ? 5 : 4;
    return undefined;
  }

  /* A shuffle-bag over one map's obstacles eligible at the given tier,
     refilling (and avoiding a same-obstacle repeat across the refill
     boundary) the same way makeTypeBag does for Breach. */
  function makeObstacleBag(mapDef, tierNum) {
    var pool = mapDef.obstacles.filter(function (ob) { return ob.minTier <= tierNum; });
    if (!pool.length) pool = mapDef.obstacles.slice();
    var bag = [], lastId = null;
    function refill() {
      var items = pool.slice();
      for (var i = items.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = items[i]; items[i] = items[j]; items[j] = t;
      }
      if (lastId && items.length > 1 && items[0].id === lastId) {
        var t2 = items[0]; items[0] = items[1]; items[1] = t2;
      }
      bag = items;
    }
    return {
      next: function () {
        if (!bag.length) refill();
        var ob = bag.shift();
        lastId = ob.id;
        return ob;
      }
    };
  }

  /* Map draw + lock system: a map is excluded once played until every map
     has come up at least once, at which point the lock clears for all of
     them -- but the just-played map stays excluded even across that reset,
     so the same map never comes up twice in a row. */
  function drawMap(history, excludeId) {
    var allIds = MAPS.map(function (m) { return m.id; });
    var hist = (history || []).slice();
    if (hist.length >= allIds.length) hist = [];
    var avail = allIds.filter(function (id) { return hist.indexOf(id) === -1 && id !== excludeId; });
    if (!avail.length) avail = allIds.filter(function (id) { return id !== excludeId; });
    if (!avail.length) avail = allIds;
    var pick = avail[Math.floor(Math.random() * avail.length)];
    hist.push(pick);
    return { id: pick, history: hist };
  }

  global.MLT = global.MLT || {};
  global.MLT.VaultMaps = {
    MAPS: MAPS,
    byId: byId,
    TYPE_ICON: TYPE_ICON,
    sizeFor: sizeFor,
    makeObstacleBag: makeObstacleBag,
    drawMap: drawMap
  };
})(typeof window !== 'undefined' ? window : globalThis);
