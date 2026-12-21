/* Hanabi Night's shared rules — deck construction, hint validity, and
 * final scoring/flavor text. The deck's actual order is a closely held
 * host-side secret (nobody, including the host's own screen, should ever
 * log it where a player could see it); this file only holds the pure,
 * stateless rules both server and client logic lean on.
 */
(function (global) {
  var COLORS = ['red', 'yellow', 'green', 'blue', 'white'];
  var COUNTS = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 }; /* per color, classic distribution */
  var MAX_HINTS = 8;
  var MAX_STRIKES = 3;

  function buildDeck() {
    var deck = [];
    var cid = 0;
    COLORS.forEach(function (c) {
      Object.keys(COUNTS).forEach(function (nStr) {
        var n = parseInt(nStr, 10);
        for (var i = 0; i < COUNTS[n]; i++) deck.push({ id: 'c' + (cid++), color: c, number: n });
      });
    });
    return deck;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function handSizeFor(playerCount) { return playerCount >= 4 ? 4 : 5; }

  /* A hint must apply to at least one card in the target's hand — Hanabi's
     one real guardrail against "hinting" pure noise. Returns the indices
     of cards the hint touches, or null if it would touch nothing. */
  function hintMatches(hand, kind, value) {
    var idx = [];
    hand.forEach(function (card, i) {
      if (!card) return;
      if (kind === 'color' && card.color === value) idx.push(i);
      if (kind === 'number' && card.number === value) idx.push(i);
    });
    return idx.length ? idx : null;
  }

  var SCORE_RATINGS = [
    { min: 25, label: 'Legendary', blurb: 'A perfect show — every color, every number. The crowd goes wild.' },
    { min: 24, label: 'Flawless', blurb: 'One short of perfect. Still the best fireworks this town has seen.' },
    { min: 20, label: 'Excellent', blurb: 'Genuinely great teamwork — you read each other well.' },
    { min: 15, label: 'Very good', blurb: 'A solid, satisfying show.' },
    { min: 10, label: 'Honorable', blurb: 'Respectable — some real highlights in there.' },
    { min: 5, label: 'Mediocre', blurb: 'A few fizzles, but you got something in the air.' },
    { min: 1, label: 'Not great', blurb: "Didn't come together tonight — happens to every crew once." },
    { min: 0, label: 'No show', blurb: 'The fireworks never got off the ground. Worth another go.' }
  ];
  function ratingFor(score) {
    for (var i = 0; i < SCORE_RATINGS.length; i++) if (score >= SCORE_RATINGS[i].min) return SCORE_RATINGS[i];
    return SCORE_RATINGS[SCORE_RATINGS.length - 1];
  }

  global.MLT = global.MLT || {};
  global.MLT.Hanabi = {
    COLORS: COLORS, COUNTS: COUNTS, MAX_HINTS: MAX_HINTS, MAX_STRIKES: MAX_STRIKES,
    buildDeck: buildDeck, shuffle: shuffle, handSizeFor: handSizeFor,
    hintMatches: hintMatches, ratingFor: ratingFor
  };
})(typeof window !== 'undefined' ? window : globalThis);
