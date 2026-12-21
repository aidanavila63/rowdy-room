/* "Alibi" — each round the game privately accuses one phone of a silly
   crime. The room sees only a vague version of the same crime, writes one
   interrogation question each, then watches the suspect answer every
   question live. Everyone (suspect included) then votes on who they think
   did it: correct guessers score, and the suspect scores for every voter
   they fooled. */
(function (global) {
  var PACKS = [
    {
      id: 'office', name: 'Workplace Crimes', emoji: '💼', accent: '#22e6ff',
      items: [
        { secret: 'You replaced the office coffee with decaf and let everyone blame the new intern for the vibe shift.', vague: 'A crime involving the coffee machine.' },
        { secret: 'You "borrowed" a coworker\'s stapler eight months ago and have been quietly using it as your own ever since.', vague: 'A crime involving office supplies.' },
        { secret: 'You replied-all to the whole company with a message meant for one person, then pretended your email was hacked.', vague: 'A crime involving a company-wide email.' },
        { secret: 'You ate a labeled lunch from the break room fridge and left the empty container for someone else to find.', vague: 'A crime involving the break room fridge.' },
        { secret: 'You booked the only good conference room for a fake meeting just so you could nap in it.', vague: 'A crime involving a conference room booking.' },
        { secret: 'You took credit for a coworker\'s idea in a meeting while they were on mute.', vague: 'A crime involving a meeting.' },
        { secret: 'You\'ve been expensing your daily coffee as "client entertainment" for a client that doesn\'t exist.', vague: 'A crime involving an expense report.' },
        { secret: 'You changed the printer default to black-and-white company-wide out of pure spite after losing an argument.', vague: 'A crime involving the office printer.' },
        { secret: 'You set every meeting invite you send to "optional" except for the ones at 8am, purely out of revenge.', vague: 'A crime involving a calendar invite.' },
        { secret: 'You\'ve been parking in the reserved spot marked for the regional manager for three weeks straight.', vague: 'A crime involving a parking spot.' },
        { secret: 'You submitted someone else\'s idea from the suggestion box as your own and won the gift card.', vague: 'A crime involving the suggestion box.' },
        { secret: 'You muted yourself on a call to loudly complain about the meeting, then forgot to unmute before complimenting it.', vague: 'A crime involving a video call.' }
      ]
    },
    {
      id: 'domestic', name: 'Household Crimes', emoji: '🏠', accent: '#ff2d95',
      items: [
        { secret: 'You ate the last slice of cake and put the empty plate back in the fridge to buy yourself time.', vague: 'A crime involving a dessert.' },
        { secret: 'You\'ve been using your roommate\'s expensive shampoo and topping it off with water so they won\'t notice.', vague: 'A crime involving a bathroom product.' },
        { secret: 'You broke a houseplant that\'s been in the family for years and quietly bought an identical one online.', vague: 'A crime involving a houseplant.' },
        { secret: 'You watched the next episode of a show you\'re supposed to be watching together, alone, and pretended you hadn\'t.', vague: 'A crime involving a TV show.' },
        { secret: 'You left a load of laundry in the washer for four days and blamed "being busy" when it started to smell.', vague: 'A crime involving the laundry.' },
        { secret: 'You used the good scissors to cut cardboard and then hid them, dull, at the back of the drawer.', vague: 'A crime involving a pair of scissors.' },
        { secret: 'You ordered food under a fake name so a past delivery mix-up wouldn\'t follow you to a new address.', vague: 'A crime involving a food delivery.' },
        { secret: 'You\'ve been letting the neighbor\'s dog into the backyard to use it as a bathroom, then hosing it down before anyone wakes up.', vague: 'A crime involving a backyard.' },
        { secret: 'You "lost" the TV remote on purpose so you could keep control of what\'s playing for one more night.', vague: 'A crime involving a TV remote.' },
        { secret: 'You microwaved fish in a shared kitchen and then opened every window and blamed it on someone who moved out months ago.', vague: 'A crime involving the kitchen.' },
        { secret: 'You\'ve been sneaking out of group chores early by claiming a phone call that never happens.', vague: 'A crime involving chores.' },
        { secret: 'You rearranged the thermostat schedule two degrees warmer and reset it back right before everyone got home.', vague: 'A crime involving the thermostat.' }
      ]
    }
  ];

  function packInfo(id) {
    for (var i = 0; i < PACKS.length; i++) if (PACKS[i].id === id) return PACKS[i];
    return PACKS[0];
  }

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
  global.MLT.ALIBI_PACKS = PACKS;
  global.MLT.alibiPackInfo = packInfo;
  if (!global.MLT.shuffle) global.MLT.shuffle = shuffle;
})(typeof window !== 'undefined' ? window : globalThis);
