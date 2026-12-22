/* "Hill to Die On" — a spicy statement, a continuous agree<->disagree
   slider, and the two people who land furthest apart get 30 seconds to
   argue it out before the room re-votes. */
(function (global) {
  var PACKS = [
    {
      id: 'food', name: 'Food Takes', emoji: '🍽️', accent: '#ffd23f',
      items: [
        'Cereal is a soup',
        'A hot dog is a sandwich',
        'Pineapple belongs on pizza',
        'Well-done steak is a crime against the cow',
        'Ketchup belongs on scrambled eggs',
        'Cold pizza for breakfast beats hot pizza',
        'Fruit salad shouldn’t have grapes in it',
        'Ranch makes everything better',
        'Cereal before milk is the only correct order',
        'A burrito is just a wet sandwich',
        'Breakfast for dinner beats breakfast for breakfast',
        'Well-seasoned fries beat a mediocre steak',
        'Mayonnaise is criminally underrated',
        'Spicy food is always better than mild food',
        'A sandwich isn’t official unless it’s cut diagonally',
        'Leftover pasta is better the next day than fresh',
        'Putting fries inside the burger is superior',
        'Soggy cereal can’t be saved, toss the bowl',
        'Brunch is just lunch with a cover charge',
        'Pickles belong on nearly everything',
        'Ice in soda is a mistake',
        'Well-done toast beats lightly toasted every time',
        'Hot sauce improves eggs more than salt does',
        'A taco is a sandwich too, fight me',
        'Reheated fries are never worth it, eat them fresh or not at all',
        'Chocolate and orange don’t actually go together',
        'A salad isn’t a meal, it’s a side pretending',
        'Putting sugar on popcorn beats butter'
      ]
    },
    {
      id: 'everyday', name: 'Everyday Takes', emoji: '🛋️', accent: '#22e6ff',
      items: [
        'It’s fine to wear socks with sandals',
        'The toilet paper roll should go over, not under',
        'Texting “k” is worse than not responding at all',
        'You should always take your shoes off inside someone else’s home',
        'Splitting the bill evenly is fairer than itemizing it',
        'Snoozing your alarm more than once is a personality flaw',
        'It’s rude to show up more than 10 minutes early',
        'A messy car says more about someone than a messy room',
        'Replying to a text instantly makes you look too available',
        'Leaving one dish in the sink “for later” is lying to yourself',
        'A loud phone call on speaker in public is unforgivable',
        'You should always let the other elevator passengers off first, no exceptions',
        'Keeping your read receipts on is the more honest way to live',
        'A made bed instantly makes the whole room feel cleaner',
        'Driving slow in the fast lane is worse than speeding',
        'It’s fine to eat the last slice without asking',
        'Group chats should mute by default after a week of silence',
        'Honking the second a light turns green is always overkill',
        'Wearing headphones in public is a legitimate “don’t talk to me” signal',
        'A to-do list you never check is worse than no list at all',
        'Leaving a voicemail is more annoying than just texting',
        'You should tip the same for takeout as for sit-down service',
        'Setting multiple alarms five minutes apart is the right move, not an overreaction',
        'Walking and scrolling your phone at the same time should be illegal in a crowd',
        'A clean inbox is a personality trait, not an accident',
        'It’s okay to cancel plans same-day if you’re honest about why',
        'Letting your phone battery drop below 20% is asking for trouble',
        'Keeping the thermostat a mystery from the rest of the house is a power move'
      ]
    },
    {
      id: 'culture', name: 'Culture Takes', emoji: '🎬', accent: '#9d6bff',
      items: [
        'Sequels are usually better than the original',
        'Reading the book first ruins the movie',
        'Karaoke is more fun to watch than to do',
        'Autotune ruins a good singer’s voice',
        'A movie under 90 minutes is automatically better paced',
        'Remakes should never be judged against the original',
        'Cliffhanger endings are a cheap trick, not good writing',
        'Laugh tracks make sitcoms funnier',
        'Subtitles on, even in your native language, is the better way to watch',
        'A twist ending doesn’t automatically make a story good',
        'The movie is almost always worse than the book, no exceptions',
        'Binge-watching a whole season in one sitting ruins it compared to weekly releases',
        'A one-season show that ends well beats a five-season show that drags',
        'Spoilers don’t actually ruin a good story',
        'Musicals are a legitimate genre, not a guilty pleasure',
        'A good villain is more memorable than a good hero',
        'Black-and-white movies hold up better than people give them credit for',
        'Animated movies are frequently better written than live-action ones',
        'A soundtrack can single-handedly make a mediocre movie worth watching',
        'Reality TV is more scripted than people want to admit, and that’s fine',
        'The book is sometimes actually worse than the movie',
        'A slow-burn plot is more satisfying than constant action',
        'Live albums are usually better than the studio version',
        'Franchise fatigue is real and most universes should have ended two movies ago',
        'An unreliable narrator is a cheap trick more often than not',
        'Dubbed is sometimes better than subtitled, depending on the show',
        'A cliffhanger season finale with no renewal announced is a betrayal of the audience'
      ]
    },
    {
      id: 'petty', name: 'Petty Takes', emoji: '😤', accent: '#ff2d95',
      items: [
        'Being “a little late” every time makes you the rude one',
        'Reply-all should require a warning label',
        'A one-star review with no explanation is worse than no review',
        'It’s okay to peek at your gift before you’re supposed to',
        'Whispering during a movie in a theater is still unforgivable',
        'Regifting is totally fine as long as they don’t find out',
        'Liking your own post is embarrassing',
        'It’s fine to just leave a group chat without saying bye',
        'Showing up to a potluck with store-bought and no effort to disguise it is disrespectful',
        'Correcting someone’s grammar in casual conversation is always rude, even when you’re right',
        '“No offense, but” never actually excuses what comes after it',
        'Posting a vague subtweet instead of just saying the thing is worse than saying the thing',
        'Leaving someone on read on purpose is a valid response sometimes',
        'Double-texting is fine, the real crime is making someone wait',
        'A gift receipt included unprompted is a subtle insult',
        'Showing up to a party exactly on time, not fashionably late, is the weird move',
        'Unfollowing without unfriending is the pettiest tool available and it’s underused',
        'Asking “are you going to finish that” is basically already asking for it',
        'A playlist on shuffle that keeps landing on the same three songs isn’t really random',
        'Returning a borrowed item later than promised, even by a day, resets the whole friendship a little',
        'Screenshotting a text to send to someone else should require consent',
        'Talking with your mouth full is worse than being a little late',
        'Clapping back in the replies is more satisfying than taking the high road',
        'A “per my last email” is objectively more savage than yelling',
        'It’s fine to silently judge someone’s font choice in a group project',
        'Leaving a long voice memo instead of just texting is a form of hostility'
      ]
    }
  ];

  function packInfo(id) {
    for (var i = 0; i < PACKS.length; i++) if (PACKS[i].id === id) return PACKS[i];
    return PACKS[0];
  }

  /* Fisher-Yates — this page doesn't load questions.js, so define it here too. */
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
  global.MLT.HTD_PACKS = PACKS;
  global.MLT.htdPackInfo = packInfo;
  if (!global.MLT.shuffle) global.MLT.shuffle = shuffle;
})(typeof window !== 'undefined' ? window : globalThis);
