/* Hanabi Night — now a Headbandz-style guessing game. One player at a time
 * is "on the clock": everyone else can see their secret item (sent straight
 * to each other player's phone, never the TV, never the clock-holder's own
 * screen) and calls out clues; the clock-holder blurts guesses out loud
 * until they get it, tap "Got it!", and the next item appears instantly.
 * This file just holds the pure, stateless word pool and the end-of-game
 * flavor-text lookup — no room state lives here.
 */
(function (global) {
  var PACKS = [
    {
      id: 'people', label: 'Famous People',
      items: [
        'Albert Einstein', 'Beyoncé', 'Taylor Swift', 'Abraham Lincoln', 'Oprah Winfrey',
        'Michael Jackson', 'Cleopatra', 'William Shakespeare', 'Elon Musk', 'Serena Williams',
        'Barack Obama', 'Marilyn Monroe', 'Leonardo da Vinci', 'Walt Disney', 'Steve Jobs',
        'Queen Elizabeth II', 'Bob Marley', 'Elvis Presley', 'Martin Luther King Jr.', 'Amelia Earhart',
        'Pablo Picasso', 'Mahatma Gandhi', 'Marie Curie', 'Muhammad Ali', 'Freddie Mercury',
        'Lady Gaga', 'Keanu Reeves', 'Dwayne Johnson', 'Rihanna', 'Drake'
      ]
    },
    {
      id: 'animals', label: 'Animals',
      items: [
        'Giraffe', 'Octopus', 'Penguin', 'Kangaroo', 'Platypus',
        'Honey badger', 'Flamingo', 'Sloth', 'Hedgehog', 'Komodo dragon',
        'Chameleon', 'Red panda', 'Narwhal', 'Peacock', 'Armadillo',
        'Tarantula', 'Electric eel', 'Seahorse', 'Meerkat', 'Axolotl',
        'Ostrich', 'Hippopotamus', 'Jellyfish', 'Raccoon', 'Porcupine',
        'Toucan', 'Walrus', 'Chinchilla', 'Pangolin', 'Mantis shrimp'
      ]
    },
    {
      id: 'screen', label: 'Movies & TV',
      items: [
        'Star Wars', 'Titanic', 'The Simpsons', 'Harry Potter', 'Jurassic Park',
        'The Office', 'Friends', 'Breaking Bad', 'Stranger Things', 'The Lion King',
        'Toy Story', 'Game of Thrones', 'Spider-Man', 'Finding Nemo', 'Shrek',
        'The Matrix', 'Jaws', 'Frozen', 'SpongeBob SquarePants', 'The Avengers',
        'Back to the Future', 'Forrest Gump', 'The Godfather', 'Home Alone', 'Avatar',
        'Squid Game', 'Barbie', 'Jurassic World', 'Ghostbusters', 'The Wizard of Oz'
      ]
    },
    {
      id: 'objects', label: 'Everyday Objects',
      items: [
        'Toothbrush', 'Umbrella', 'Stapler', 'Traffic light', 'Fire extinguisher',
        'Wine glass', 'Clothespin', 'Flashlight', 'Ice cube tray', 'Bicycle helmet',
        'Rubber duck', 'Coat hanger', 'Doorbell', 'Alarm clock', 'Salt shaker',
        'Band-aid', 'Garden hose', 'Pencil sharpener', 'Weighing scale', 'Light bulb',
        'Vacuum cleaner', 'Toaster', 'Treadmill', 'Fishing rod', 'Chopsticks',
        'Paperclip', 'Candle', 'Trampoline', 'Mirror', 'Backpack'
      ]
    },
    {
      id: 'jobs', label: 'Jobs & Occupations',
      items: [
        'Firefighter', 'Lifeguard', 'Dentist', 'Pilot', 'Chef',
        'Electrician', 'Librarian', 'Veterinarian', 'Plumber', 'Referee',
        'Flight attendant', 'Barista', 'Surgeon', 'Lawyer', 'Zookeeper',
        'Mail carrier', 'Tattoo artist', 'Park ranger', 'Tailor', 'Beekeeper',
        'Locksmith', 'Choreographer', 'Astronaut', 'Translator', 'Private investigator',
        'Lumberjack', 'Scuba instructor', 'Funeral director', 'Puppeteer', 'Sommelier'
      ]
    },
    {
      id: 'food', label: 'Food & Drink',
      items: [
        'Sushi', 'Pizza', 'Tacos', 'Spaghetti', 'Croissant',
        'Popcorn', 'Mac and cheese', 'Dumplings', 'Pancakes', 'Hot sauce',
        'Smoothie', 'Guacamole', 'Bubble tea', 'Ramen', 'Birthday cake',
        'Nachos', 'Maple syrup', 'Kimchi', 'Churros', 'Peanut butter',
        'Espresso', 'Watermelon', 'Marshmallow', 'Hummus', 'Caramel',
        'Grilled cheese', 'Cotton candy', 'Falafel', 'Milkshake', 'Pretzel'
      ]
    },
    {
      id: 'fiction', label: 'Fictional Characters',
      items: [
        'Harry Potter', 'Batman', 'Mickey Mouse', 'Sherlock Holmes', 'Darth Vader',
        'Elsa', 'SpongeBob', 'Shrek', 'Homer Simpson', 'Yoda',
        'Winnie the Pooh', 'Spider-Man', 'Dracula', 'Cinderella', 'The Grinch',
        'Peter Pan', 'Sonic the Hedgehog', 'Gandalf', 'Wonder Woman', 'Pikachu',
        'Luigi', 'Captain Hook', 'The Joker', 'Buzz Lightyear', 'Scooby-Doo'
      ]
    }
  ];

  var SCORE_RATINGS = [
    { min: 15, label: 'Hall of Famer', blurb: 'Nobody in this room was safe from your guessing.' },
    { min: 11, label: 'Sharp as a tack', blurb: 'Clue-givers barely got a word out before you had it.' },
    { min: 7, label: 'Solid run', blurb: 'A respectable haul — good ear for a clue.' },
    { min: 4, label: 'Getting there', blurb: 'A few good reads mixed in with some head-scratchers.' },
    { min: 1, label: 'Tough crowd', blurb: 'The clues just weren\u2019t landing tonight.' },
    { min: 0, label: 'Blanked', blurb: 'Not one — but hey, somebody\u2019s got to hold the room\u2019s average up.' }
  ];
  function ratingFor(score) {
    for (var i = 0; i < SCORE_RATINGS.length; i++) if (score >= SCORE_RATINGS[i].min) return SCORE_RATINGS[i];
    return SCORE_RATINGS[SCORE_RATINGS.length - 1];
  }

  function allItems() {
    var out = [];
    PACKS.forEach(function (p) { p.items.forEach(function (it) { out.push(it); }); });
    return out;
  }

  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  global.MLT = global.MLT || {};
  global.MLT.Hanabi = {
    PACKS: PACKS, allItems: allItems, shuffle: shuffle, ratingFor: ratingFor
  };
})(typeof window !== 'undefined' ? window : globalThis);
