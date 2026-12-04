// Demo content for the parchment UI. In the game this comes from the shared sheet (Words,
// Sentences, Tips, Results). Telugu is shown in script with an ISO-style transliteration.

export const LESSON = {
  title: 'Go & Do',
  number: 1,
  intro: 'Every Telugu verb is built like a little train: the stem carries the meaning, a marker in the middle tells you when, and the ending tells you who. Learn the three carriages and you can say who goes, who does, and who doesn\'t.',
  learn: ['Build a verb from stem, tense marker and ending', 'Say who is doing it with six person endings', 'Put a sentence in Telugu order', 'Three ways to say no'],
  reward: 'The lanterns of the lesson house are lit.',
};

// Morpheme blocks: kind = stem | tense | person | neg
export const ANATOMY = [
  {
    parts: [{ kind: 'stem', te: 'వెళ్', tr: 'veḷ', lab: 'stem · go' }, { kind: 'tense', te: 'త్', tr: 't', lab: 'now / will' }, { kind: 'person', te: 'ఆను', tr: 'ānu', lab: 'I' }],
    whole: [['s', 'వెళ్'], ['t', 'తా'], ['p', 'ను']], tr: 'veḷtānu', en: 'I go · I will go',
  },
  {
    parts: [{ kind: 'stem', te: 'చే', tr: 'cē', lab: 'stem · do' }, { kind: 'tense', te: 'స్త్', tr: 'st', lab: 'now / will' }, { kind: 'person', te: 'ఆను', tr: 'ānu', lab: 'I' }],
    whole: [['s', 'చే'], ['t', 'స్తా'], ['p', 'ను']], tr: 'cēstānu', en: 'I do · I will do',
  },
];

export const CONJUGATION = [
  { who: 'నేను', whoTr: 'nēnu', en: 'I', go: ['వెళ్', 'తా', 'ను'], goTr: 'veḷtānu', end: '-ānu' },
  { who: 'నువ్వు', whoTr: 'nuvvu', en: 'you', go: ['వెళ్', 'తా', 'వు'], goTr: 'veḷtāvu', end: '-āvu' },
  { who: 'అతను', whoTr: 'atanu', en: 'he', go: ['వెళ్', 'తా', 'డు'], goTr: 'veḷtāḍu', end: '-āḍu' },
  { who: 'ఆమె', whoTr: 'āme', en: 'she', go: ['వెళ్', 'తుం', 'ది'], goTr: 'veḷtundi', end: '-undi' },
  { who: 'మేము', whoTr: 'mēmu', en: 'we', go: ['వెళ్', 'తా', 'ము'], goTr: 'veḷtāmu', end: '-āmu' },
  { who: 'మీరు', whoTr: 'mīru', en: 'you all · they', go: ['వెళ్', 'తా', 'రు'], goTr: 'veḷtāru', end: '-āru' },
];

export const SOV = {
  words: [
    { te: 'నేను', tr: 'nēnu', role: 'who', c: 'var(--m-person)' },
    { te: 'బజారుకు', tr: 'bajāru-ku', role: 'where · to', c: 'var(--sea)' },
    { te: 'వెళ్తాను', tr: 'veḷtānu', role: 'verb · last', c: 'var(--m-stem)' },
  ],
  gloss: 'I · to the market · will go',
  en: '“I will go to the market.”',
};

export const NEGATIVES = [
  { te: 'వెళ్ళను', tr: 'veḷḷanu', meaning: 'I won\'t go · I don\'t go', how: 'Drop the tense marker; the ending still says who.' },
  { te: 'వెళ్ళలేదు', tr: 'veḷḷalēdu', meaning: 'I didn\'t go', how: 'Add లేదు (lēdu) after the verb. Same form for everyone.' },
  { te: 'వెళ్ళకు', tr: 'veḷḷaku', meaning: 'Don\'t go!', how: 'A command: add -ku. Use it when telling someone not to.' },
];

export const TRY_IT = {
  ask: 'Build: “she will go”',
  answer: ['stem', 'tense', 'undi'],
  tiles: [
    { id: 'undi', kind: 'person', te: 'ఉంది', tr: 'undi' },
    { id: 'stem', kind: 'stem', te: 'వెళ్', tr: 'veḷ' },
    { id: 'anu', kind: 'person', te: 'ఆను', tr: 'ānu' },
    { id: 'tense', kind: 'tense', te: 'త్', tr: 't' },
    { id: 'adu', kind: 'person', te: 'ఆడు', tr: 'āḍu' },
  ],
  result: 'వెళ్తుంది', resultTr: 'veḷtundi',
};

// One sentence set (a tree): statement, negative, question, open question.
export const TREE = {
  number: 1, lesson: 'Lesson 1 · Go & Do', stage: 8, stageName: 'Flowering', mastery: 54,
  sentences: [
    { k: 'S', te: 'నేను బజారుకు వెళ్తాను.', tr: 'nēnu bajāruku veḷtānu.', en: 'I will go to the market.', due: true,
      gloss: [['నేను', 'I'], ['బజారుకు', 'to the market'], ['వెళ్తాను', 'will go']] },
    { k: 'N', te: 'నేను బజారుకు వెళ్ళను.', tr: 'nēnu bajāruku veḷḷanu.', en: 'I won\'t go to the market.', due: true,
      gloss: [['నేను', 'I'], ['బజారుకు', 'to the market'], ['వెళ్ళను', 'won\'t go']] },
    { k: 'Q', te: 'నువ్వు బజారుకు వెళ్తావా?', tr: 'nuvvu bajāruku veḷtāvā?', en: 'Will you go to the market?', due: false,
      gloss: [['నువ్వు', 'you'], ['బజారుకు', 'to the market'], ['వెళ్తావా', 'will go + ?']] },
    { k: 'O', te: 'నువ్వు ఎక్కడికి వెళ్తావు?', tr: 'nuvvu ekkaḍiki veḷtāvu?', en: 'Where will you go?', due: true,
      gloss: [['నువ్వు', 'you'], ['ఎక్కడికి', 'where to'], ['వెళ్తావు', 'will go']] },
  ],
  words: ['నేను', 'నువ్వు', 'బజారుకు', 'ఎక్కడికి', 'వెళ్ళు'],
  known: ['నేను', 'నువ్వు', 'వెళ్ళు'],
};

// Due cards for one watering session. dir: 'en-te' (say it aloud) or 'te-en' (recall meaning).
export const REVIEW = [
  { s: 0, dir: 'en-te' },
  { s: 3, dir: 'te-en' },
  { s: 1, dir: 'en-te' },
  { s: 2, dir: 'te-en' },
];

export const WORDS = [
  { te: 'వెళ్ళు', tr: 'veḷḷu', en: 'to go', pos: 'verb', dir: 'te-en',
    forms: [['వెళ్తాను', 'I go / will go'], ['వెళ్ళాను', 'I went'], ['వెళ్ళను', 'I won\'t go'], ['వెళ్ళలేదు', 'I didn\'t go']],
    example: { te: 'అతను ఇంటికి వెళ్ళాడు.', tr: 'atanu iṇṭiki veḷḷāḍu.', en: 'He went home.' } },
  { te: 'బజారు', tr: 'bajāru', en: 'market', pos: 'noun', dir: 'en-te',
    forms: [['బజారుకు', 'to the market'], ['బజారులో', 'in the market'], ['బజారు నుండి', 'from the market'], ['బజార్లు', 'markets']],
    example: { te: 'బజారులో పండ్లు ఉన్నాయి.', tr: 'bajārulō paṇḍlu unnāyi.', en: 'There is fruit in the market.' } },
];

export const TIPS = [
  { n: 'i', hand: 'తను (thanu) → -āḍu for a man, -undi for a woman.', note: 'వెళ్తాడు · వెళ్తుంది' },
  { n: 'ii', hand: 'The verb always comes last. Everything else can move.', note: 'Lesson 1' },
  { n: 'iii', hand: 'లేదు = “didn\'t” for everyone, no ending needed!', note: 'వెళ్ళలేదు' },
  { n: 'iv', hand: 'Add -ā to make a yes/no question: వెళ్తావు → వెళ్తావా?', note: 'Lesson 1' },
];

export const LETTER = {
  date: 'The 3rd of December',
  grade: 'B+',
  scores: [['Fluency', 0.72], ['Verb endings', 0.81], ['Negatives', 0.58], ['Questions', 0.77]],
  body: 'We talked about your trip to the market. Your verb endings were steady: you never once mixed up -āvu and -āru. When I asked where you\'d go, you answered without pausing. Negatives are still slow; you reached for లేదు when వెళ్ళను was needed.',
  weak: [{ te: 'నేను బజారుకు వెళ్ళను.', tree: 1 }, { te: 'ఆమె పని చేయదు.', tree: 7 }],
  sign: 'your conversation partner',
};
