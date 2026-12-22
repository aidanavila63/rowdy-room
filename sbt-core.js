/* Secret Saboteur's shared content and pure rules — the trivia bank,
 * vote-tally logic, and final-result flavor text. Kept stateless so both
 * the presenter and (indirectly, via what the host tells them) the player
 * can reason about outcomes the same way.
 */
(function (global) {
  /* Each question: { q, options: [4], correctIndex }. General-knowledge,
     no pop-culture trivia recent enough to go stale, nothing with a single
     "well actually" asterisk. */
  var QUESTIONS = [
    { q: 'What is the largest ocean on Earth?', options: ['Atlantic', 'Indian', 'Pacific', 'Arctic'], correctIndex: 2 },
    { q: 'How many strings does a standard violin have?', options: ['4', '5', '6', '8'], correctIndex: 0 },
    { q: 'What gas do plants primarily absorb from the air?', options: ['Oxygen', 'Nitrogen', 'Carbon dioxide', 'Helium'], correctIndex: 2 },
    { q: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], correctIndex: 1 },
    { q: 'What is the capital of Canada?', options: ['Toronto', 'Vancouver', 'Ottawa', 'Montreal'], correctIndex: 2 },
    { q: 'How many sides does a hexagon have?', options: ['5', '6', '7', '8'], correctIndex: 1 },
    { q: 'What is the chemical symbol for gold?', options: ['Gd', 'Go', 'Au', 'Ag'], correctIndex: 2 },
    { q: 'Which organ pumps blood through the human body?', options: ['Liver', 'Heart', 'Lungs', 'Kidney'], correctIndex: 1 },
    { q: 'What is the smallest prime number?', options: ['0', '1', '2', '3'], correctIndex: 2 },
    { q: 'Which continent is the Sahara Desert located on?', options: ['Asia', 'Africa', 'Australia', 'South America'], correctIndex: 1 },
    { q: 'How many players are on a standard soccer team on the field?', options: ['9', '10', '11', '12'], correctIndex: 2 },
    { q: 'What is the freezing point of water in Celsius?', options: ['-10', '0', '10', '32'], correctIndex: 1 },
    { q: 'Which country gifted the Statue of Liberty to the United States?', options: ['Spain', 'France', 'Italy', 'United Kingdom'], correctIndex: 1 },
    { q: 'What is the main ingredient in guacamole?', options: ['Tomato', 'Avocado', 'Onion', 'Lime'], correctIndex: 1 },
    { q: 'How many bones are in the adult human body?', options: ['186', '206', '226', '246'], correctIndex: 1 },
    { q: 'Which ocean liner sank on its maiden voyage in 1912?', options: ['Lusitania', 'Britannic', 'Titanic', 'Olympic'], correctIndex: 2 },
    { q: 'What is the tallest land animal?', options: ['Elephant', 'Giraffe', 'Horse', 'Camel'], correctIndex: 1 },
    { q: 'Which language has the most native speakers worldwide?', options: ['English', 'Hindi', 'Mandarin Chinese', 'Spanish'], correctIndex: 2 },
    { q: 'What do bees collect from flowers to make honey?', options: ['Pollen', 'Nectar', 'Sap', 'Seeds'], correctIndex: 1 },
    { q: 'How many continents are there?', options: ['5', '6', '7', '8'], correctIndex: 2 },
    { q: 'Which instrument has 88 keys?', options: ['Organ', 'Accordion', 'Piano', 'Harpsichord'], correctIndex: 2 },
    { q: 'What is the hardest natural substance on Earth?', options: ['Gold', 'Quartz', 'Diamond', 'Iron'], correctIndex: 2 },
    { q: 'Which country is home to the kangaroo in the wild?', options: ['South Africa', 'Australia', 'New Zealand', 'Brazil'], correctIndex: 1 },
    { q: 'What is the currency of Japan?', options: ['Won', 'Yuan', 'Yen', 'Ringgit'], correctIndex: 2 },
    { q: 'How many colors are in a rainbow?', options: ['5', '6', '7', '8'], correctIndex: 2 },
    { q: 'Which planet has the most moons in our solar system?', options: ['Jupiter', 'Saturn', 'Neptune', 'Uranus'], correctIndex: 1 },
    { q: 'What is the longest river in the world?', options: ['Amazon', 'Nile', 'Yangtze', 'Mississippi'], correctIndex: 1 },
    { q: 'Which sport is played at Wimbledon?', options: ['Golf', 'Cricket', 'Tennis', 'Rugby'], correctIndex: 2 },
    { q: 'What is the primary language spoken in Brazil?', options: ['Spanish', 'Portuguese', 'French', 'Italian'], correctIndex: 1 },
    { q: 'How many legs does a spider have?', options: ['6', '8', '10', '12'], correctIndex: 1 },
    { q: 'Which metal is liquid at room temperature?', options: ['Lead', 'Mercury', 'Tin', 'Zinc'], correctIndex: 1 },
    { q: 'What is the national sport of Canada (summer)?', options: ['Hockey', 'Lacrosse', 'Baseball', 'Curling'], correctIndex: 1 },
    { q: 'Which shape has three sides?', options: ['Square', 'Pentagon', 'Triangle', 'Hexagon'], correctIndex: 2 },
    { q: 'What is the closest star to Earth?', options: ['Proxima Centauri', 'The Sun', 'Sirius', 'Polaris'], correctIndex: 1 },
    { q: 'How many minutes are in a full day?', options: ['1440', '1240', '1640', '1040'], correctIndex: 0 }
  ];

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function pickQuestions(n) {
    return shuffle(QUESTIONS).slice(0, Math.min(n, QUESTIONS.length));
  }

  /* quota: how many total correct answers (summed across every round) the
     crew needs to "ship the numbers" — scaled to how many rounds and how
     many people are answering each one.
     Retuned from 0.62 → 0.76 after playtesting showed the saboteur had
     basically no path to a win: honest players on this question bank
     land correct roughly 80-90% of the time on their own, so a 0.62 quota
     (of roundCount*playerCount) sat BELOW what the crew clears purely by
     chance even if the saboteur throws every single round — the
     saboteur's choice never actually moved the outcome. At 0.76 the quota
     sits above the "saboteur sabotages everything" expected score and
     below the "saboteur blends in every round" expected score, so a
     cooperative-looking saboteur still clears it comfortably for the
     crew, but real sabotage meaningfully threatens the quota and forces
     the room to actually consider calling a vote instead of coasting. */
  var TARGET_RATIO = 0.76;
  function computeQuota(roundCount, playerCount) {
    return Math.max(1, Math.round(roundCount * playerCount * TARGET_RATIO));
  }

  /* Vote tally: `votes` is {voterId: targetId}. Returns {topId, topCount,
     totalPlayers} — caller decides the majority bar (needs > half of
     totalPlayers, not just of those who voted, since a no-show shouldn't
     make it easier to convict someone). */
  function tallyVotes(votes, playerIds) {
    var counts = {};
    playerIds.forEach(function (id) { counts[id] = 0; });
    Object.keys(votes).forEach(function (voter) {
      var target = votes[voter];
      if (counts[target] !== undefined) counts[target]++;
    });
    var topId = null, topCount = -1;
    playerIds.forEach(function (id) {
      if (counts[id] > topCount) { topCount = counts[id]; topId = id; }
    });
    return { topId: topId, topCount: topCount, counts: counts };
  }

  var RESULT_COPY = {
    quota: { title: 'Quota hit — crew wins', blurb: 'The numbers shipped before the saboteur could tank them enough.' },
    busted: { title: 'Busted — crew wins', blurb: 'The room put it together and called it right.' },
    saboteur_win: { title: 'Got away with it — saboteur wins', blurb: 'The quota slipped and nobody ever pinned it on them.' },
    abandoned: { title: 'Saboteur bailed — crew wins', blurb: 'They left before the room could catch them. Default win.' }
  };

  global.MLT = global.MLT || {};
  global.MLT.Saboteur = {
    QUESTIONS: QUESTIONS, shuffle: shuffle, pickQuestions: pickQuestions,
    computeQuota: computeQuota, tallyVotes: tallyVotes, RESULT_COPY: RESULT_COPY
  };
})(typeof window !== 'undefined' ? window : globalThis);
