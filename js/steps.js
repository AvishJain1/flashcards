// What the guided tour says. tour.js does the pointing.
export const TOUR = { key: 'cardinal.v1', name: 'Cardinal', when: '#app > *', steps: [
  { on: ['h1'], at: '#/', title: 'What to do today', text: 'Cardinal works out which cards you\'re about to forget and shows you only those.' },
  { on: ['a[href="#/study/all"]'], at: '#/', title: 'Study now', text: 'Look at the front, try to remember, turn the card over, then say how well you knew it. That answer decides when you see it next.' },
  { on: ['.deck', 'a[href^="#/deck/"]'], at: '#/', title: 'Decks', text: 'Each stack is one subject. Open it to see, add or change its cards.' },
  { on: ['[data-do=new-deck]'], at: '#/', title: 'Make your own', text: 'Start a deck here. You can type cards one at a time or paste in a whole list.' },
  { on: ['[data-do=anki]'], at: '#/', title: 'Coming from Anki?', text: 'Open an .apkg file and its cards arrive as a new deck.' },
  { on: ['main', '#app h1'], at: '#/stats', title: 'Progress', text: 'How much you remember, how many cards are coming up, and the days you\'ve studied.' },
  { on: ['[data-do=settings]'], at: '#/', title: 'Settings', text: 'Set how many new cards you get a day and make a backup. This tour is in here too.' },
] };
