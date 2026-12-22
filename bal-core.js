/* Tower of Balance's shared physics and pure rules. Stateless on purpose —
 * the host is the only place that owns the real G.ball/G.zone, but every
 * number that moves them lives here so it can be sanity-checked without a
 * DOM or a bus (see the inline Node checks run during development).
 */
(function (global) {
  var ACCEL = 0.22;      /* how hard a fully-tilted room pushes the ball each tick */
  var FRICTION = 0.985;  /* velocity damping per tick, so it settles instead of oscillating forever */
  var TICK_MS = 100;
  var HOLD_MS = 1500;    /* must sit inside the target zone this long, continuously, to bank it */
  var ZONE_RADIUS = 6;
  var ZONE_LIFE_MS = 12000;
  var ZONE_MIN = 15, ZONE_MAX = 85; /* keep the zone reachable, never right at an edge */

  function avgTilt(tilts) {
    var vals = Object.keys(tilts).map(function (k) { return tilts[k]; }).filter(function (v) { return typeof v === 'number'; });
    if (!vals.length) return 0;
    var sum = 0; vals.forEach(function (v) { sum += v; });
    return Math.max(-1, Math.min(1, sum / vals.length));
  }

  function randomZoneCenter() {
    return ZONE_MIN + Math.random() * (ZONE_MAX - ZONE_MIN);
  }

  function makeZone(now, avoidNear) {
    var center = randomZoneCenter();
    /* try once more if it landed suspiciously close to where the ball already is,
       just so a fresh zone doesn't sometimes spawn for a free instant bank */
    if (typeof avoidNear === 'number' && Math.abs(center - avoidNear) < ZONE_RADIUS * 2) {
      center = randomZoneCenter();
    }
    return { center: center, radius: ZONE_RADIUS, spawnedAt: now, expiresAt: now + ZONE_LIFE_MS, holdStart: null };
  }

  /* One physics step. Returns a NEW {ball, zone, dropped, banked, expired}
     rather than mutating in place, so a caller (or a test) can inspect
     exactly what happened on this tick. `tilt` is already the room's
     averaged -1..1 value. */
  function tick(ball, zone, tilt, now) {
    var vel = (ball.vel + tilt * ACCEL) * FRICTION;
    var pos = ball.pos + vel;

    var dropped = pos <= 0 || pos >= 100;
    if (dropped) {
      return { ball: { pos: 50, vel: 0 }, zone: makeZone(now, 50), dropped: true, banked: false, expired: false };
    }

    var inZone = zone && Math.abs(pos - zone.center) <= zone.radius;
    var newZone = zone;
    var banked = false, expired = false;

    if (zone) {
      if (inZone) {
        var holdStart = zone.holdStart === null ? now : zone.holdStart;
        if (now - holdStart >= HOLD_MS) {
          banked = true;
          newZone = makeZone(now, pos);
        } else {
          newZone = { center: zone.center, radius: zone.radius, spawnedAt: zone.spawnedAt, expiresAt: zone.expiresAt, holdStart: holdStart };
        }
      } else {
        if (zone.holdStart !== null) newZone = { center: zone.center, radius: zone.radius, spawnedAt: zone.spawnedAt, expiresAt: zone.expiresAt, holdStart: null };
        if (!banked && now > zone.expiresAt) {
          expired = true;
          newZone = makeZone(now, pos);
        }
      }
    }

    return { ball: { pos: pos, vel: vel }, zone: newZone, dropped: false, banked: banked, expired: expired };
  }

  var DROP_RATINGS = [
    { max: 0, label: 'Steady hands', blurb: 'Not one drop the whole way — a flawless balancing act.' },
    { max: 1, label: 'Barely wobbled', blurb: 'One slip, otherwise rock solid.' },
    { max: 2, label: 'Shaky but got there', blurb: 'A couple of stumbles, but the room pulled it together.' },
    { max: 99, label: 'White-knuckle finish', blurb: 'Every drop in the book, and you still made it.' }
  ];
  function dropsRating(drops) {
    for (var i = 0; i < DROP_RATINGS.length; i++) if (drops <= DROP_RATINGS[i].max) return DROP_RATINGS[i];
    return DROP_RATINGS[DROP_RATINGS.length - 1];
  }

  global.MLT = global.MLT || {};
  global.MLT.Balance = {
    ACCEL: ACCEL, FRICTION: FRICTION, TICK_MS: TICK_MS, HOLD_MS: HOLD_MS,
    ZONE_RADIUS: ZONE_RADIUS, ZONE_LIFE_MS: ZONE_LIFE_MS,
    avgTilt: avgTilt, makeZone: makeZone, tick: tick, dropsRating: dropsRating
  };
})(typeof window !== 'undefined' ? window : globalThis);
