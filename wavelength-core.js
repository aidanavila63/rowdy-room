/* Wavelength Sync's shared content — the spectrum word-pairs and the
 * scoring-zone math — used by both the presenter (which owns the secret
 * target and awards points) and the player pages (which just need the
 * same pair list to render the dial consistently). The target is always
 * a plain 0-100 number; everything about "how close is close enough" is
 * expressed as a function of that number so there's one source of truth.
 */
(function (global) {
  var PAIRS = [
    ['Overrated', 'Underrated'],
    ['Hot', 'Cold'],
    ['Boring', 'Thrilling'],
    ['Useless', 'Essential'],
    ['Cheap', 'Expensive'],
    ['Weak flex', 'Huge flex'],
    ['Lowkey', 'Highkey'],
    ['Tiny', 'Massive'],
    ['Safe choice', 'Bold choice'],
    ['Forgettable', 'Iconic'],
    ['Chill', 'Chaotic'],
    ['Guilty pleasure', 'Genuinely great'],
    ['Low effort', 'Over-the-top'],
    ['Childish', 'Mature'],
    ['Niche', 'Mainstream'],
    ['Would not survive a day', 'Would thrive'],
    ['Red flag', 'Green flag'],
    ['Quiet night in', 'Wild night out'],
    ['Petty', 'Reasonable'],
    ['Basic', 'Unique'],
    ['Slow burn', 'Instant hit'],
    ['Awkward', 'Smooth'],
    ['Villain behavior', 'Hero behavior'],
    ['Overkill', 'Not enough'],
    ['Old-fashioned', 'Futuristic']
  ];

  /* Scoring zones mirror the classic "closer = more points, with a
     generous near-miss band" shape: centered on the target, four widths,
     each worth less than the one inside it. Distances are in 0-100 units. */
  var ZONES = [
    { within: 4, pts: 4, label: 'Bullseye' },
    { within: 8, pts: 3, label: 'Right there' },
    { within: 13, pts: 2, label: 'Close' },
    { within: 20, pts: 1, label: 'In the neighborhood' }
  ];

  function pickPair() { return PAIRS[Math.floor(Math.random() * PAIRS.length)]; }
  function randomTarget() { return Math.round(10 + Math.random() * 80); } /* keep clear of the hard edges */

  function scoreFor(target, landed) {
    var d = Math.abs(target - landed);
    for (var i = 0; i < ZONES.length; i++) if (d <= ZONES[i].within) return ZONES[i];
    return { within: Infinity, pts: 0, label: 'Off the chart' };
  }

  var SYNC_RATINGS = [
    { min: 0.85, label: 'Telepathic', blurb: 'This room is basically one brain.' },
    { min: 0.65, label: 'In the zone', blurb: "You're reading each other well." },
    { min: 0.4, label: 'On the same page', blurb: 'More hits than misses — solid.' },
    { min: 0.2, label: 'Static on the line', blurb: 'A few wavelengths crossed tonight.' },
    { min: 0, label: 'Different planets', blurb: 'Back to the drawing board on how this room thinks.' }
  ];
  function syncRating(totalPts, maxPts) {
    var ratio = maxPts > 0 ? totalPts / maxPts : 0;
    for (var i = 0; i < SYNC_RATINGS.length; i++) if (ratio >= SYNC_RATINGS[i].min) return SYNC_RATINGS[i];
    return SYNC_RATINGS[SYNC_RATINGS.length - 1];
  }

  global.MLT = global.MLT || {};
  global.MLT.Wavelength = {
    PAIRS: PAIRS,
    ZONES: ZONES,
    pickPair: pickPair,
    randomTarget: randomTarget,
    scoreFor: scoreFor,
    syncRating: syncRating
  };
})(typeof window !== 'undefined' ? window : globalThis);
