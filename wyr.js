/* "Would You Rather: Escalation" — ladders of two-option prompts that get
   more extreme each round. Each ladder ("chain") is an ordered list of
   single options; a round pairs two adjacent items, and whichever one gets
   FEWER votes (the one the room was more reluctant about) survives to face
   the next item in the ladder — so the dare only ever gets bigger. */
(function (global) {
  var CHAINS = [
    {
      id: 'spice', name: 'Spice Ladder', emoji: '🌶️', accent: '#ff3b5c',
      items: [
        'put ketchup on it',
        'put sriracha on it',
        'put a whole jalapeño on it',
        'put a scoop of wasabi on it',
        'put a whole ghost pepper on it',
        'put a pinch of Carolina Reaper flakes on it',
        'put a drop of pure capsaicin extract on it'
      ]
    },
    {
      id: 'money', name: 'Money Ladder', emoji: '💸', accent: '#ffd23f',
      items: [
        'find $20 on the sidewalk',
        'get a surprise $500 refund',
        'win a free vacation with no expiration date',
        'get a $10,000 bonus at the job you already have',
        'win a car, fully paid off',
        'win five years of rent-free living',
        'win a million dollars, taxed at 90%'
      ]
    },
    {
      id: 'fear', name: 'Fear Ladder', emoji: '😱', accent: '#9d6bff',
      items: [
        'hold a spider for ten seconds',
        'ride the tallest rollercoaster in the world',
        'go skydiving',
        'swim in the open ocean at night',
        'spend a night alone in a supposedly haunted house',
        'bungee jump off a bridge',
        'free-solo a small cliff with a harness as backup'
      ]
    },
    {
      id: 'chore', name: 'Chore Ladder', emoji: '🧹', accent: '#3dff9e',
      items: [
        'do the dishes every night for a week',
        'clean out a stranger\'s garage',
        'deep clean a gas station bathroom',
        'mow a football field with scissors',
        'hand-wash every window in an office building',
        'shovel an entire parking lot alone',
        'clear out a hoarder\'s storage unit'
      ]
    },
    {
      id: 'stage', name: 'Public Ladder', emoji: '🎤', accent: '#22e6ff',
      items: [
        'sing happy birthday out loud in a quiet café',
        'give a toast at a stranger\'s wedding',
        'do five minutes of stand-up comedy',
        'give a TED-style talk with zero prep',
        'host a game show live on stage',
        'get roasted by a comedian in front of a crowd',
        'have your most embarrassing text read aloud on live TV'
      ]
    },
    {
      id: 'bugs', name: 'Bug Ladder', emoji: '🐛', accent: '#3dff9e',
      items: [
        'let a ladybug crawl across your hand',
        'hold a live cricket for ten seconds',
        'let a daddy longlegs walk up your arm',
        'hold a handful of mealworms',
        'let a tarantula walk across your lap',
        'sleep in a room with a loose spider somewhere in it',
        'let a scorpion (stinger confirmed removed) sit on your shoulder'
      ]
    },
    {
      id: 'heights', name: 'Height Ladder', emoji: '🪜', accent: '#ffd23f',
      items: [
        'stand on the top rung of a stepladder',
        'walk across a low balance beam',
        'cross a rope bridge over a shallow creek',
        'stand at the edge of a tall building\'s observation deck',
        'walk across a glass-floor skywalk',
        'rappel down the side of a building',
        'stand on a narrow ledge with full safety gear, no net'
      ]
    },
    {
      id: 'silence', name: 'Silence Ladder', emoji: '🤫', accent: '#9d6bff',
      items: [
        'go one hour without talking',
        'go a full car ride without saying a word',
        'go an entire meal out communicating only by writing notes',
        'go one full day without talking to anyone',
        'go a weekend alone with no phone calls or texting',
        'go a full week with zero conversation, notes included',
        'go a month with no conversation of any kind'
      ]
    },
    {
      id: 'cold', name: 'Cold Ladder', emoji: '🥶', accent: '#22e6ff',
      items: [
        'finish your shower on cold for the last ten seconds',
        'walk to the mailbox in short sleeves in winter',
        'take a fully cold shower',
        'sit outside in the cold with no coat for ten minutes',
        'jump into a cold lake in early spring',
        'take an ice bath for one minute',
        'take an ice bath for five minutes'
      ]
    },
    {
      id: 'heat', name: 'Heat Ladder', emoji: '🥵', accent: '#ff3b5c',
      items: [
        'sit in a parked car with no AC for five minutes',
        'wear a winter coat for an hour on a warm day',
        'spend thirty minutes in a sauna',
        'spend an hour doing yard work at midday in summer',
        'run a mile in full winter clothing',
        'spend a full afternoon with no AC or fans in summer',
        'spend an entire day in direct sun with no shade breaks'
      ]
    },
    {
      id: 'mess', name: 'Mess Ladder', emoji: '🧽', accent: '#ffd23f',
      items: [
        'get a pie thrown in your face',
        'get doused with a bucket of confetti and glitter',
        'crawl through a mud puddle',
        'sit in a kiddie pool of cold spaghetti',
        'get hosed down with a bucket of melted ice cream',
        'belly-flop into a pit of baked beans',
        'spend an hour fully covered in finger paint, no washing up allowed'
      ]
    },
    {
      id: 'noise', name: 'Noise Ladder', emoji: '📢', accent: '#ff2d95',
      items: [
        'listen to one song on repeat for an hour',
        'sit next to a crying baby on a long flight',
        'listen to a dripping faucet all night',
        'wear a fire alarm chirping battery-low for a week',
        'sit front row at a rock concert with no earplugs',
        'listen to nails on a chalkboard for one full minute',
        'have a car alarm going off outside your window all night'
      ]
    },
    {
      id: 'smell', name: 'Smell Ladder', emoji: '👃', accent: '#3dff9e',
      items: [
        'smell a gym bag that\'s been forgotten for a week',
        'ride in a car that reeks of spilled milk',
        'clean out a fridge with forgotten leftovers',
        'sit next to an overflowing dumpster on a hot day',
        'spend an hour in a locker room after a tournament',
        'muck out a barn stall',
        'spend a whole day working at a skunk rescue, no mask allowed'
      ]
    },
    {
      id: 'sleep', name: 'Sleep Ladder', emoji: '😴', accent: '#9d6bff',
      items: [
        'take a 20-minute nap on a hard floor',
        'sleep with the lights on for a week',
        'sleep on a couch for a month',
        'sleep in a tent in your own backyard for a week',
        'pull one all-nighter with no caffeine',
        'sleep on the floor, no mattress, for a month',
        'run on four hours of sleep a night for a month straight'
      ]
    },
    {
      id: 'offline', name: 'Tech-Free Ladder', emoji: '📵', accent: '#22e6ff',
      items: [
        'go a day without checking social media',
        'go a weekend with your phone on airplane mode',
        'go a week without streaming anything',
        'go a week with a flip phone as your only device',
        'go a month without social media',
        'go a month with no internet at home',
        'go three months with no smartphone at all'
      ]
    },
    {
      id: 'fame', name: 'Fame Ladder', emoji: '🌟', accent: '#ff3b5c',
      items: [
        'get recognized once by a stranger in public',
        'have a local news segment done about you',
        'go mildly viral for something embarrassing',
        'have paparazzi-style photos taken of your errands',
        'have a fan account made about you that you can\'t control',
        'be unable to go anywhere without being recognized',
        'have your name trend online for a full week'
      ]
    },
    {
      id: 'workout', name: 'Workout Ladder', emoji: '🏋️', accent: '#3dff9e',
      items: [
        'do fifty jumping jacks right now',
        'hold a plank for two minutes',
        'do a hundred push-ups spread over the day',
        'run a 5k with zero training',
        'do a full CrossFit-style workout cold',
        'run a half marathon with minimal training',
        'do an Ironman-distance triathlon with three months to prepare'
      ]
    },
    {
      id: 'critters', name: 'Animal Encounter Ladder', emoji: '🐍', accent: '#ffd23f',
      items: [
        'pet a friendly, leashed dog you\'ve never met',
        'hold a chicken at a petting zoo',
        'hand-feed a goat at a farm',
        'hold a non-venomous snake',
        'swim in a lake you know has turtles in it',
        'go snorkeling in open water with reef sharks nearby (guided, caged if needed)',
        'hand-feed a full-grown alligator at a professional sanctuary'
      ]
    },
    {
      id: 'wait', name: 'Waiting Ladder', emoji: '⏳', accent: '#22e6ff',
      items: [
        'wait in line for twenty minutes for coffee',
        'sit in airport security for an hour',
        'wait on hold with customer service for two hours',
        'sit in standstill traffic for three hours',
        'wait a full day for a delayed flight',
        'wait in a DMV-style line for an entire afternoon, every seat taken',
        'be stuck waiting on a delayed connection overnight in an airport'
      ]
    },
    {
      id: 'travel', name: 'Travel Discomfort Ladder', emoji: '✈️', accent: '#9d6bff',
      items: [
        'take the middle seat on a two-hour flight',
        'ride a red-eye flight in economy',
        'take a twelve-hour bus ride with no AC',
        'fly economy on a sixteen-hour international flight',
        'road-trip for three days straight with no hotel stops',
        'backpack through a country with only carry-on luggage for a month',
        'take a slow boat crossing that lasts a full week'
      ]
    },
    {
      id: 'grossfood', name: 'Gross-Out Food Ladder', emoji: '🤢', accent: '#ff2d95',
      items: [
        'eat a spoonful of plain mustard',
        'eat a raw onion like an apple',
        'eat a spoonful of mayonnaise, no seasoning',
        'drink a cup of pickle juice',
        'eat a whole lemon like an orange',
        'eat a spoonful of anchovy paste straight',
        'eat a durian fruit, no plugging your nose'
      ]
    },
    {
      id: 'givenup', name: 'Give-It-Up Ladder', emoji: '💎', accent: '#ffd23f',
      items: [
        'give up your favorite snack for a week',
        'give up coffee for a month',
        'give up your car and bike everywhere for a month',
        'give up your TV and streaming for three months',
        'give up all takeout and delivery for six months',
        'give up your favorite hobby for a year',
        'give up air conditioning and heating for a full year'
      ]
    },
    {
      id: 'kindness', name: 'Random Acts Ladder', emoji: '🎁', accent: '#3dff9e',
      items: [
        'pay for the coffee of the person behind you',
        'leave an unusually generous tip for a stranger',
        'write a genuine compliment card to a random coworker',
        'cover a stranger\'s full grocery bill at checkout',
        'anonymously cover a stranger\'s rent for one month',
        'fund a stranger\'s small business idea off a pitch alone',
        'anonymously pay off a stranger\'s student loan in full'
      ]
    },
    {
      id: 'bet', name: 'Competition Ladder', emoji: '🏆', accent: '#ff3b5c',
      items: [
        'bet your dessert on a coin flip with a friend',
        'bet doing the dishes for a week on a game of rock-paper-scissors',
        'bet your Friday night plans on a trivia head-to-head',
        'bet a month of chores on an arm-wrestling match',
        'bet your vacation destination choice on a single game of pool',
        'bet a week\'s paycheck on a friendly poker game',
        'bet your car for a year on one high-stakes game of your choice'
      ]
    },
    {
      id: 'career', name: 'Career Ladder', emoji: '💼', accent: '#22e6ff',
      items: [
        'work one Saturday shift you didn\'t plan for',
        'take on a coworker\'s least favorite task for a week',
        'switch desks with whoever has the worst one in the office',
        'relocate to a new city for a promotion',
        'work night shifts for six months straight',
        'take a demotion for a much shorter commute',
        'relocate to a different country for your dream job, starting tomorrow'
      ]
    },
    {
      id: 'wardrobe', name: 'Wardrobe Ladder', emoji: '👕', accent: '#9d6bff',
      items: [
        'wear mismatched socks in public all week',
        'wear a loud, ugly holiday sweater to work for a day',
        'wear your pajamas to run errands in broad daylight',
        'wear a full costume to a normal grocery run',
        'wear a swimsuit to a formal event, over your actual outfit',
        'wear the exact same outfit every day for a month',
        'wear a full, unmistakable mascot costume to work for a week'
      ]
    },
    {
      id: 'social', name: 'Awkward Social Ladder', emoji: '💬', accent: '#ffd23f',
      items: [
        'accidentally call your teacher or boss "mom" or "dad"',
        'wave back at someone who was waving at a person behind you',
        'show up to a costume party in normal clothes',
        'get caught talking about someone right as they walk in',
        'send a text complaining about someone directly to that person',
        'get caught singing loudly to yourself by your entire office',
        'have an old, cringey diary entry read aloud at a family dinner'
      ]
    },
    {
      id: 'water', name: 'Water Ladder', emoji: '🌊', accent: '#22e6ff',
      items: [
        'get splashed by a passing car on a rainy day',
        'walk fully clothed into a shallow pool',
        'get dunked backward off a dock',
        'ride a soaking-wet log flume twice in a row',
        'go whitewater rafting on a beginner rapid',
        'jump off a ten-foot cliff into a lake',
        'swim across a cold open-water lake, half a mile, with a safety boat alongside'
      ]
    },
    {
      id: 'pain', name: 'Pain Tolerance Ladder', emoji: '🤕', accent: '#ff2d95',
      items: [
        'get a paper cut and shrug it off',
        'rip off a small bandage fast',
        'get a flu shot with no flinching',
        'sit through a deep-tissue massage on a sore muscle',
        'get a tattoo the size of a coin',
        'get a cavity filled with no numbing',
        'run a marathon on a mildly sprained ankle, medically cleared to attempt it'
      ]
    },
    {
      id: 'fomo', name: 'FOMO Ladder', emoji: '📴', accent: '#3dff9e',
      items: [
        'skip one friend\'s small get-together',
        'miss the first ten minutes of a movie everyone\'s hyped for',
        'skip a concert for a band you like',
        'miss a close friend\'s birthday party',
        'skip a once-a-year family reunion',
        'miss a close friend\'s milestone celebration entirely',
        'miss your own graduation ceremony for a one-time opportunity elsewhere'
      ]
    },
    {
      id: 'memory', name: 'Memory Ladder', emoji: '🧠', accent: '#ff3b5c',
      items: [
        'forget one mildly embarrassing memory forever',
        'forget the plot of your favorite movie so you can watch it fresh',
        'forget how one video game ends so you can replay it blind',
        'forget a whole vacation\'s memories, photos included',
        'forget a full year of memories, keeping photos and journals to piece it back together',
        'forget how to ride a bike and have to relearn it',
        'forget one entire language you\'ve learned, from scratch'
      ]
    }
  ];

  function chainInfo(id) {
    for (var i = 0; i < CHAINS.length; i++) if (CHAINS[i].id === id) return CHAINS[i];
    return CHAINS[0];
  }

  /* Fisher-Yates shuffle — same generic helper questions.js exposes for
     Most Likely To's pack rotation. This page doesn't load questions.js,
     so define it here too (guarded, in case both ever load together). */
  function shuffle(a, rnd) {
    a = a.slice();
    rnd = rnd || Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  global.MLT = global.MLT || {};
  global.MLT.WYR_CHAINS = CHAINS;
  global.MLT.wyrChainInfo = chainInfo;
  if (!global.MLT.shuffle) global.MLT.shuffle = shuffle;
})(typeof window !== 'undefined' ? window : globalThis);
