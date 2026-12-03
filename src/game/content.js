// Lesson content for the phase 1 demo. Text is shown romanized, in the tutor's spelling
// (long vowels doubled, no diacritics). `te` holds the Telugu script and is used only to drive
// the text-to-speech stand-in; it is never displayed.

export const LESSONS = [
  {
    id: 'l1',
    number: 1,
    title: 'Go & Do',
    intro: 'Two verbs carry most of a day: vellatam, to go, and cheyatam, to do. Learn how one verb changes for when it happens and who does it, and you can already say where you are going and what you will do.',
    learn: ['The parts of a verb: what + when + who', 'Saying “I will go” and “I went”', 'Three ways to say no', 'Asking yes/no and open questions'],
    // Word cards for the morning raid: lemmas plus the key forms. Other forms are learned in sentences.
    words: [
      { id: 'nenu', ro: 'nenu', te: 'నేను', en: 'I', pos: 'pronoun' },
      { id: 'nuvvu', ro: 'nuvvu', te: 'నువ్వు', en: 'you (friendly)', pos: 'pronoun' },
      { id: 'atanu', ro: 'atanu', te: 'అతను', en: 'he', pos: 'pronoun' },
      { id: 'repu', ro: 'repu', te: 'రేపు', en: 'tomorrow', pos: 'time' },
      { id: 'ninna', ro: 'ninna', te: 'నిన్న', en: 'yesterday', pos: 'time' },
      { id: 'eeroju', ro: 'eeroju', te: 'ఈరోజు', en: 'today', pos: 'time' },
      { id: 'bazaaru', ro: 'bazaaru', te: 'బజారు', en: 'market', pos: 'noun' },
      { id: 'illu', ro: 'illu', te: 'ఇల్లు', en: 'house, home', pos: 'noun' },
      { id: 'intiki', ro: 'intiki', te: 'ఇంటికి', en: 'to home', pos: 'noun + ki', note: 'illu changes to inti- before an ending.' },
      { id: 'pani', ro: 'pani', te: 'పని', en: 'work', pos: 'noun' },
      { id: 'ki', ro: '-ki / -ku', te: 'బజారుకి', en: 'to (a place)', pos: 'ending', note: 'bazaaru + ki = bazaaruki, to the market.' },
      { id: 'ekkadiki', ro: 'ekkadiki', te: 'ఎక్కడికి', en: 'to where?', pos: 'question word' },
      { id: 'emi', ro: 'emi', te: 'ఏమి', en: 'what?', pos: 'question word' },
      { id: 'aa', ro: '-aa?', te: 'వెళ్తావా', en: 'turns it into a yes/no question', pos: 'ending', note: 'Add -aa to the verb: veltaavu → veltaavaa?' },
      { id: 'vellatam', ro: 'vellatam', te: 'వెళ్ళటం', en: 'to go', pos: 'verb' },
      { id: 'cheyatam', ro: 'cheyatam', te: 'చేయటం', en: 'to do', pos: 'verb' },
      { id: 'veltaanu', ro: 'veltaanu', te: 'వెళ్తాను', en: 'I will go', pos: 'verb form', note: 'vel + t + aanu' },
      { id: 'vellaanu', ro: 'vellaanu', te: 'వెళ్ళాను', en: 'I went', pos: 'verb form', note: 'vell + aanu' },
      { id: 'vellanu', ro: 'vellanu', te: 'వెళ్ళను', en: 'I won’t go', pos: 'verb form', note: 'No tense marker at all: vell + anu.' },
      { id: 'vellaledu', ro: 'vellaledu', te: 'వెళ్ళలేదు', en: 'I didn’t go', pos: 'verb form', note: 'vella + ledu, the same for everyone.' },
      { id: 'chestaanu', ro: 'chestaanu', te: 'చేస్తాను', en: 'I will do', pos: 'verb form', note: 'che + st + aanu' },
      { id: 'cheyyanu', ro: 'cheyyanu', te: 'చెయ్యను', en: 'I won’t do', pos: 'verb form' },
    ],
    // One tree = one set of four sentences: statement, negative, yes/no question, open question.
    trees: [
      {
        name: 'Going tomorrow',
        words: ['nenu', 'nuvvu', 'repu', 'bazaaru', 'ki', 'ekkadiki', 'aa', 'vellatam', 'veltaanu', 'vellanu'],
        sentences: [
          { k: 'S', ro: 'Nenu repu bazaaruki veltaanu.', te: 'నేను రేపు బజారుకి వెళ్తాను.', en: 'I will go to the market tomorrow.', gloss: [['Nenu', 'I'], ['repu', 'tomorrow'], ['bazaaruki', 'to the market'], ['veltaanu', 'will go']] },
          { k: 'N', ro: 'Nenu repu bazaaruki vellanu.', te: 'నేను రేపు బజారుకి వెళ్ళను.', en: 'I won’t go to the market tomorrow.', gloss: [['Nenu', 'I'], ['repu', 'tomorrow'], ['bazaaruki', 'to the market'], ['vellanu', 'won’t go']] },
          { k: 'Q', ro: 'Nuvvu repu bazaaruki veltaavaa?', te: 'నువ్వు రేపు బజారుకి వెళ్తావా?', en: 'Will you go to the market tomorrow?', gloss: [['Nuvvu', 'you'], ['repu', 'tomorrow'], ['bazaaruki', 'to the market'], ['veltaavaa', 'will (you) go?']] },
          { k: 'O', ro: 'Nuvvu repu ekkadiki veltaavu?', te: 'నువ్వు రేపు ఎక్కడికి వెళ్తావు?', en: 'Where will you go tomorrow?', gloss: [['Nuvvu', 'you'], ['repu', 'tomorrow'], ['ekkadiki', 'to where'], ['veltaavu', 'will go']] },
        ],
      },
      {
        name: 'Went yesterday',
        words: ['nenu', 'atanu', 'ninna', 'illu', 'intiki', 'ekkadiki', 'aa', 'vellatam', 'vellaanu', 'vellaledu'],
        sentences: [
          { k: 'S', ro: 'Nenu ninna intiki vellaanu.', te: 'నేను నిన్న ఇంటికి వెళ్ళాను.', en: 'I went home yesterday.', gloss: [['Nenu', 'I'], ['ninna', 'yesterday'], ['intiki', 'to home'], ['vellaanu', 'went']] },
          { k: 'N', ro: 'Nenu ninna intiki vellaledu.', te: 'నేను నిన్న ఇంటికి వెళ్ళలేదు.', en: 'I didn’t go home yesterday.', gloss: [['Nenu', 'I'], ['ninna', 'yesterday'], ['intiki', 'to home'], ['vellaledu', 'didn’t go']] },
          { k: 'Q', ro: 'Atanu ninna intiki vellaadaa?', te: 'అతను నిన్న ఇంటికి వెళ్ళాడా?', en: 'Did he go home yesterday?', gloss: [['Atanu', 'he'], ['ninna', 'yesterday'], ['intiki', 'to home'], ['vellaadaa', 'went?']] },
          { k: 'O', ro: 'Atanu ninna ekkadiki vellaadu?', te: 'అతను నిన్న ఎక్కడికి వెళ్ళాడు?', en: 'Where did he go yesterday?', gloss: [['Atanu', 'he'], ['ninna', 'yesterday'], ['ekkadiki', 'to where'], ['vellaadu', 'went']] },
        ],
      },
      {
        name: 'Work today',
        words: ['nenu', 'nuvvu', 'eeroju', 'pani', 'emi', 'aa', 'cheyatam', 'chestaanu', 'cheyyanu'],
        sentences: [
          { k: 'S', ro: 'Nenu eeroju pani chestaanu.', te: 'నేను ఈరోజు పని చేస్తాను.', en: 'I will work today.', gloss: [['Nenu', 'I'], ['eeroju', 'today'], ['pani', 'work'], ['chestaanu', 'will do']] },
          { k: 'N', ro: 'Nenu eeroju pani cheyyanu.', te: 'నేను ఈరోజు పని చెయ్యను.', en: 'I won’t work today.', gloss: [['Nenu', 'I'], ['eeroju', 'today'], ['pani', 'work'], ['cheyyanu', 'won’t do']] },
          { k: 'Q', ro: 'Nuvvu eeroju pani chestaavaa?', te: 'నువ్వు ఈరోజు పని చేస్తావా?', en: 'Will you work today?', gloss: [['Nuvvu', 'you'], ['eeroju', 'today'], ['pani', 'work'], ['chestaavaa', 'will (you) do?']] },
          { k: 'O', ro: 'Nuvvu eeroju emi chestaavu?', te: 'నువ్వు ఈరోజు ఏమి చేస్తావు?', en: 'What will you do today?', gloss: [['Nuvvu', 'you'], ['eeroju', 'today'], ['emi', 'what'], ['chestaavu', 'will do']] },
        ],
      },
    ],
    // Lesson book diagrams.
    anatomy: [
      { parts: [['vel', 'stem', 'go'], ['t', 'tense', 'will'], ['aanu', 'person', 'I']], whole: 'veltaanu', en: 'I will go', te: 'వెళ్తాను' },
      { parts: [['che', 'stem', 'do'], ['st', 'tense', 'will'], ['aanu', 'person', 'I']], whole: 'chestaanu', en: 'I will do', te: 'చేస్తాను' },
    ],
    conjugation: [
      { who: 'nenu', en: 'I', go: ['vel', 't', 'aanu'], te: 'నేను వెళ్తాను' },
      { who: 'nuvvu', en: 'you', go: ['vel', 't', 'aavu'], te: 'నువ్వు వెళ్తావు' },
      { who: 'atanu', en: 'he', go: ['vel', 't', 'aadu'], te: 'అతను వెళ్తాడు' },
      { who: 'aame', en: 'she', go: ['vel', 't', 'undi'], te: 'ఆమె వెళ్తుంది' },
      { who: 'memu', en: 'we', go: ['vel', 't', 'aamu'], te: 'మేము వెళ్తాము' },
      { who: 'vaallu', en: 'they', go: ['vel', 't', 'aaru'], te: 'వాళ్ళు వెళ్తారు' },
    ],
    order: { words: [['Nenu', 'who', 'var(--m-person)'], ['bazaaruki', 'to where', 'var(--sea)'], ['veltaanu', 'does what', 'var(--m-stem)']], gloss: 'I · to-the-market · will-go', en: 'I will go to the market.', te: 'నేను బజారుకి వెళ్తాను.' },
    negatives: [
      { ro: 'vellanu', te: 'వెళ్ళను', meaning: 'I won’t go', how: 'Drop the tense marker: vell + anu.' },
      { ro: 'vellaledu', te: 'వెళ్ళలేదు', meaning: 'I didn’t go', how: 'Add ledu. It never changes with the person.' },
      { ro: 'vellaku', te: 'వెళ్ళకు', meaning: 'Don’t go!', how: 'Telling someone not to: vella + ku.' },
    ],
    tryIt: {
      ask: 'Build “she will go”',
      tiles: [['vel', 'stem'], ['t', 'tense'], ['aanu', 'person'], ['undi', 'person'], ['aadu', 'person'], ['st', 'tense']],
      answer: ['vel', 't', 'undi'],
      result: 'veltundi', te: 'వెళ్తుంది',
    },
    tip: 'Long vowels are written twice. vellanu (won’t go) and vellaanu (went) differ only by that one long vowel, so stretch it when you speak!',
  },
];

// Every sentence on the island, with stable ids "lessonId:tree:sentence".
export function allSentences() {
  const out = [];
  for (const L of LESSONS)
    L.trees.forEach((t, ti) => t.sentences.forEach((s, si) => out.push({ ...s, id: `${L.id}:${ti}:${si}`, lesson: L.id, tree: ti })));
  return out;
}

export function allWords() {
  const out = [];
  for (const L of LESSONS) for (const w of L.words) out.push({ ...w, lesson: L.id });
  return out;
}
