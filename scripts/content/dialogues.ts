// Micro-dialogues: 2–4 lines, recurring everyday scenes, built only from words the
// unit (or an earlier one) has taught. Script is composed from the verified lexicon at build time.

export interface DialogueDef {
  id: string
  unit: string
  kind: 'micro' | 'cumulative' | 'recap'
  title: string
  context: string
  lines: [speaker: 'A' | 'B', rom: string, en: string][]
  questions: { prompt: string; options: string[]; answer: number; kind: 'literal' | 'transfer'; targets: string[] }[]
}

export const DIALOGUES: DialogueDef[] = [
  {
    id: 'u01-a', unit: 'u01', kind: 'micro', title: 'Leaving work',
    context: 'Two colleagues are leaving the office at the end of the day.',
    lines: [
      ['A', 'Meeru ekkadiki velthunnaaru?', 'Where are you going?'],
      ['B', 'Nenu intiki velthunnaanu. Meeru?', "I'm going home. And you?"],
      ['A', 'Nenu gym ki velthunnaanu.', "I'm going to the gym."],
    ],
    questions: [
      { prompt: 'Where is B going?', options: ['home', 'to the gym', 'to the office'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg', 'te.lex.intiki'] },
      { prompt: 'Who is going to the gym?', options: ['A, the speaker', 'B', 'both of them'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
      { prompt: 'How would B ask A the same question?', options: ['Meeru ekkadiki velthunnaaru?', 'Nenu ekkadiki velthunnaanu?', 'Meeru intiki velthunnaaru.'], answer: 0, kind: 'transfer', targets: ['te.form.progressive.2resp', 'te.lex.ekkadiki'] },
    ],
  },
  {
    id: 'u01-b', unit: 'u01', kind: 'micro', title: 'An evening call',
    context: 'A friend calls in the evening and asks what you are doing.',
    lines: [
      ['A', 'Meeru emi chesthunnaaru?', 'What are you doing?'],
      ['B', 'Nenu vanta chesthunnaanu. Meeru emi chesthunnaaru?', "I'm cooking. What are you doing?"],
      ['A', 'Nenu intiki velthunnaanu.', "I'm going home."],
    ],
    questions: [
      { prompt: 'What is B doing?', options: ['cooking', 'going home', 'going to the gym'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
      { prompt: 'What is A doing?', options: ['going home', 'cooking', 'going to the office'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg', 'te.lex.intiki'] },
      { prompt: 'Which ending means "you" (respectful)?', options: ['-naaru', '-naanu'], answer: 0, kind: 'transfer', targets: ['te.form.progressive.2resp'] },
    ],
  },
  {
    id: 'u02-a', unit: 'u02', kind: 'micro', title: 'A friend on the street',
    context: 'Your friend sees you on the street. Friends use Nuvvu.',
    lines: [
      ['A', 'Nuvvu ippudu intiki velthunnaavaa?', 'Are you going home now?'],
      ['B', 'Avunu, nenu intiki velthunnaanu. Nuvvu?', "Yes, I'm going home. You?"],
      ['A', 'Nenu park ki velthunnaanu.', "I'm going to the park."],
    ],
    questions: [
      { prompt: 'What did A ask?', options: ['Are you going home now?', 'Where are you going now?', 'Are you going to the park?'], answer: 0, kind: 'literal', targets: ['te.q.yesno', 'te.form.progressive.2sg'] },
      { prompt: 'Where is A going?', options: ['to the park', 'home', 'to the gym'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
      { prompt: 'B wants to ask an elder the same question. Which fits?', options: ['Meeru ippudu intiki velthunnaaraa?', 'Nuvvu ippudu intiki velthunnaavaa?'], answer: 0, kind: 'transfer', targets: ['te.register.you'] },
    ],
  },
  {
    id: 'u02-b', unit: 'u02', kind: 'micro', title: 'An elder neighbour',
    context: 'An older neighbour greets you in the morning. You both use Meeru.',
    lines: [
      ['A', 'Meeru office ki velthunnaaraa?', 'Are you going to the office?'],
      ['B', 'Avunu. Meeru ekkadiki velthunnaaru?', 'Yes. Where are you going?'],
      ['A', 'Nenu intiki velthunnaanu.', "I'm going home."],
    ],
    questions: [
      { prompt: 'Is B going to the office?', options: ['yes', 'no', "we don't know"], answer: 0, kind: 'literal', targets: ['te.lex.avunu', 'te.q.yesno'] },
      { prompt: 'Why do they say Meeru, not Nuvvu?', options: ['to be respectful', 'because there are many people', 'because it is a question'], answer: 0, kind: 'transfer', targets: ['te.register.you'] },
    ],
  },
  {
    id: 'u03-a', unit: 'u03', kind: 'micro', title: 'At a family gathering',
    context: 'Your cousin points out two relatives across the room.',
    lines: [
      ['A', 'Athanu ekkadiki velthunnaadu?', 'Where is he going?'],
      ['B', 'Athanu office ki velthunnaadu.', "He's going to the office."],
      ['A', 'Aame emi chesthondi?', 'What is she doing?'],
      ['B', 'Aame vanta chesthondi.', "She's cooking."],
    ],
    questions: [
      { prompt: 'Who is going to the office?', options: ['he', 'she', 'B'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3m'] },
      { prompt: 'What is she doing?', options: ['cooking', 'going to the office', 'making a call'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3f', 'te.chunk.vanta'] },
      { prompt: '"She is going to the office" would be…', options: ['Aame office ki velthondi.', 'Aame office ki velthunnaadu.', 'Athanu office ki velthondi.'], answer: 0, kind: 'transfer', targets: ['te.form.progressive.3f'] },
    ],
  },
  {
    id: 'u03-b', unit: 'u03', kind: 'micro', title: 'Out of the window',
    context: 'Two friends watch the neighbours from a window.',
    lines: [
      ['A', 'Aame ippudu park ki velthondaa?', 'Is she going to the park now?'],
      ['B', 'Avunu. Athanu phone chesthunnaadu.', "Yes. He's making a call."],
    ],
    questions: [
      { prompt: 'Is she going to the park?', options: ['yes', 'no'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3f', 'te.q.yesno'] },
      { prompt: 'What is he doing?', options: ['making a call', 'cooking', 'going to the park'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3m', 'te.chunk.phone'] },
    ],
  },
  {
    id: 'u04-a', unit: 'u04', kind: 'micro', title: 'Weekend plans, right now',
    context: 'A relative calls while your family is heading out.',
    lines: [
      ['A', 'Meeru ekkadiki velthunnaaru?', 'Where are you (all) going?'],
      ['B', 'Memu park ki velthunnaamu. Vaallu intiki velthunnaaru.', "We're going to the park. They're going home."],
    ],
    questions: [
      { prompt: 'Where are B and family going?', options: ['to the park', 'home', 'to the gym'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1pl'] },
      { prompt: 'Is the caller included in "Memu"?', options: ['no', 'yes'], answer: 0, kind: 'transfer', targets: ['te.pronoun.inclusive'] },
      { prompt: 'Who is going home?', options: ['they', 'we', 'the caller'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3pl'] },
    ],
  },
  {
    id: 'u04-b', unit: 'u04', kind: 'micro', title: 'You and me',
    context: 'You and your partner are in the kitchen together.',
    lines: [
      ['A', 'Manamu ippudu emi chesthunnaamu?', 'What are we doing now?'],
      ['B', 'Manamu vanta chesthunnaamu!', "We're cooking!"],
    ],
    questions: [
      { prompt: 'Who is cooking?', options: ['both speakers', 'only B', 'other people'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1pl', 'te.pronoun.inclusive'] },
    ],
  },
  {
    id: 'u05-a', unit: 'u05', kind: 'micro', title: 'A wrong guess',
    context: 'A colleague guesses where you are going and gets it wrong.',
    lines: [
      ['A', 'Meeru gym ki velthunnaaraa?', 'Are you going to the gym?'],
      ['B', 'Ledu, nenu gym ki vellatledu. Nenu intiki velthunnaanu.', "No, I'm not going to the gym. I'm going home."],
    ],
    questions: [
      { prompt: 'Is B going to the gym?', options: ['no', 'yes'], answer: 0, kind: 'literal', targets: ['te.neg.progressive', 'te.lex.ledu'] },
      { prompt: 'Where is B going?', options: ['home', 'to the gym', 'to the office'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
      { prompt: '"She isn\'t going to the gym" would be…', options: ['Aame gym ki vellatledu.', 'Aame gym ki velthondi.'], answer: 0, kind: 'transfer', targets: ['te.neg.progressive'] },
    ],
  },
  {
    id: 'u05-b', unit: 'u05', kind: 'micro', title: 'Is she cooking?',
    context: 'Someone asks about your sister.',
    lines: [
      ['A', 'Aame vanta chesthondaa?', 'Is she cooking?'],
      ['B', 'Ledu, aame vanta cheyatledu. Aame phone chesthondi.', "No, she isn't cooking. She's making a call."],
    ],
    questions: [
      { prompt: 'What is she actually doing?', options: ['making a call', 'cooking', 'going home'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3f'] },
      { prompt: 'Which word says "isn\'t doing"?', options: ['cheyatledu', 'chesthondi', 'chesthondaa'], answer: 0, kind: 'literal', targets: ['te.neg.progressive'] },
    ],
  },
  {
    id: 'u06-a', unit: 'u06', kind: 'micro', title: 'Yesterday\'s log',
    context: 'A colleague asks about yesterday.',
    lines: [
      ['A', 'Meeru ninna ekkadiki vellaaru?', 'Where did you go yesterday?'],
      ['B', 'Nenu ninna office ki vellaanu. Meeru?', 'I went to the office yesterday. And you?'],
      ['A', 'Nenu park ki vellaanu.', 'I went to the park.'],
    ],
    questions: [
      { prompt: 'When is this about?', options: ['yesterday', 'now', 'tomorrow'], answer: 0, kind: 'literal', targets: ['te.lex.ninna', 'te.form.past.1sg'] },
      { prompt: 'Where did B go?', options: ['to the office', 'to the park', 'home'], answer: 0, kind: 'literal', targets: ['te.form.past.1sg'] },
      { prompt: '"I am going to the park" (now) would be…', options: ['Nenu park ki velthunnaanu.', 'Nenu park ki vellaanu.'], answer: 0, kind: 'transfer', targets: ['te.form.progressive.1sg', 'te.form.past.1sg'] },
    ],
  },
  {
    id: 'u06-b', unit: 'u06', kind: 'micro', title: 'Then and now',
    context: 'Two friends catch up.',
    lines: [
      ['A', 'Nuvvu ninna emi chesaavu?', 'What did you do yesterday?'],
      ['B', 'Nenu ninna vanta chesaanu. Ippudu nenu gym ki velthunnaanu.', "I cooked yesterday. Now I'm going to the gym."],
    ],
    questions: [
      { prompt: 'What did B do yesterday?', options: ['cooked', 'went to the gym', 'went home'], answer: 0, kind: 'literal', targets: ['te.form.past.1sg'] },
      { prompt: 'What is B doing now?', options: ['going to the gym', 'cooking', 'going home'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
    ],
  },
  {
    id: 'u07-a', unit: 'u07', kind: 'micro', title: 'Who went where',
    context: 'Your aunt asks what everyone did yesterday.',
    lines: [
      ['A', 'Athanu ninna ekkadiki vellaadu?', 'Where did he go yesterday?'],
      ['B', 'Athanu ninna office ki vellaadu. Aame park ki vellindi.', 'He went to the office yesterday. She went to the park.'],
    ],
    questions: [
      { prompt: 'Who went to the park?', options: ['she', 'he', 'both'], answer: 0, kind: 'literal', targets: ['te.form.past.3f'] },
      { prompt: 'Where did he go?', options: ['to the office', 'to the park', 'home'], answer: 0, kind: 'literal', targets: ['te.form.past.3m'] },
      { prompt: '"She went to the office" would be…', options: ['Aame office ki vellindi.', 'Aame office ki vellaadu.'], answer: 0, kind: 'transfer', targets: ['te.form.past.3f'] },
    ],
  },
  {
    id: 'u07-b', unit: 'u07', kind: 'micro', title: 'The family report',
    context: 'Your aunt keeps going.',
    lines: [
      ['A', 'Vaallu ninna emi chesaaru?', 'What did they do yesterday?'],
      ['B', 'Vaallu vanta chesaaru. Memu gym ki vellaamu.', 'They cooked. We went to the gym.'],
    ],
    questions: [
      { prompt: 'Who cooked?', options: ['they', 'we', 'she'], answer: 0, kind: 'literal', targets: ['te.form.past.3pl'] },
      { prompt: 'Who went to the gym?', options: ['B and others, not the aunt', 'they', 'the aunt'], answer: 0, kind: 'literal', targets: ['te.form.past.1pl'] },
    ],
  },
  {
    id: 'u08-a', unit: 'u08', kind: 'micro', title: 'Fixing the log',
    context: 'Someone has the story of yesterday wrong.',
    lines: [
      ['A', 'Athanu ninna gym ki vellaadaa?', 'Did he go to the gym yesterday?'],
      ['B', 'Ledu, athanu gym ki vellaledu. Athanu intiki vellaadu.', "No, he didn't go to the gym. He went home."],
    ],
    questions: [
      { prompt: 'Did he go to the gym?', options: ['no', 'yes'], answer: 0, kind: 'literal', targets: ['te.neg.past'] },
      { prompt: 'Where did he go?', options: ['home', 'to the gym', 'to the office'], answer: 0, kind: 'literal', targets: ['te.form.past.3m'] },
    ],
  },
  {
    id: 'u08-b', unit: 'u08', kind: 'micro', title: 'Not now, not yesterday',
    context: 'A friend checks on your office plans.',
    lines: [
      ['A', 'Nuvvu ippudu office ki velthunnaavaa?', 'Are you going to the office now?'],
      ['B', 'Ledu, nenu vellatledu.', "No, I'm not going."],
      ['A', 'Nuvvu ninna office ki vellaavaa?', 'Did you go to the office yesterday?'],
      ['B', 'Ledu, nenu ninna vellaledu.', "No, I didn't go yesterday."],
    ],
    questions: [
      { prompt: 'Which one means "didn\'t go"?', options: ['vellaledu', 'vellatledu'], answer: 0, kind: 'literal', targets: ['te.neg.past', 'te.neg.progressive'] },
      { prompt: 'Is B going to the office now?', options: ['no', 'yes'], answer: 0, kind: 'literal', targets: ['te.neg.progressive'] },
    ],
  },
  {
    id: 'u09-a', unit: 'u09', kind: 'micro', title: 'Tomorrow\'s plans',
    context: 'Colleagues talk about tomorrow.',
    lines: [
      ['A', 'Meeru repu ekkadiki velthaaru?', 'Where will you go tomorrow?'],
      ['B', 'Nenu repu office ki velthaanu. Meeru?', "I'll go to the office tomorrow. And you?"],
      ['A', 'Nenu repu gym ki velthaanu.', "I'll go to the gym tomorrow."],
    ],
    questions: [
      { prompt: 'When is this about?', options: ['tomorrow', 'yesterday', 'now'], answer: 0, kind: 'literal', targets: ['te.lex.repu', 'te.form.future.1sg'] },
      { prompt: 'Where will A go?', options: ['to the gym', 'to the office', 'home'], answer: 0, kind: 'literal', targets: ['te.form.future.1sg'] },
    ],
  },
  {
    id: 'u09-b', unit: 'u09', kind: 'micro', title: 'Three days',
    context: 'A friend asks about yesterday and tomorrow.',
    lines: [
      ['A', 'Nuvvu ninna emi chesaavu?', 'What did you do yesterday?'],
      ['B', 'Nenu ninna vanta chesaanu.', 'I cooked yesterday.'],
      ['A', 'Repu emi chesthaavu?', 'What will you do tomorrow?'],
      ['B', 'Repu nenu park ki velthaanu.', "Tomorrow I'll go to the park."],
    ],
    questions: [
      { prompt: 'What will B do tomorrow?', options: ['go to the park', 'cook', 'go to the gym'], answer: 0, kind: 'literal', targets: ['te.form.future.1sg'] },
      { prompt: 'Which is "I went"?', options: ['vellaanu', 'velthaanu', 'velthunnaanu'], answer: 0, kind: 'transfer', targets: ['te.form.past.1sg', 'te.form.future.1sg'] },
    ],
  },
  {
    id: 'u10-a', unit: 'u10', kind: 'micro', title: 'The family outing',
    context: 'Planning tomorrow together.',
    lines: [
      ['A', 'Manamu repu ekkadiki velthaamu?', 'Where will we go tomorrow?'],
      ['B', 'Manamu park ki velthaamu. Athanu office ki velthaadu.', "We'll go to the park. He'll go to the office."],
      ['A', 'Aame emi chesthundi?', 'What will she do?'],
      ['B', 'Aame vanta chesthundi.', "She'll cook."],
    ],
    questions: [
      { prompt: 'Who will go to the office?', options: ['he', 'she', 'everyone'], answer: 0, kind: 'literal', targets: ['te.form.future.3m'] },
      { prompt: 'What will she do?', options: ['cook', 'go to the park', 'go to the office'], answer: 0, kind: 'literal', targets: ['te.form.future.3f'] },
    ],
  },
  {
    id: 'u10-b', unit: 'u10', kind: 'micro', title: 'Going home tomorrow',
    context: 'Asking about relatives\' travel.',
    lines: [
      ['A', 'Vaallu repu intiki velthaaraa?', 'Will they go home tomorrow?'],
      ['B', 'Avunu, vaallu repu intiki velthaaru.', "Yes, they'll go home tomorrow."],
    ],
    questions: [
      { prompt: 'Will they go home tomorrow?', options: ['yes', 'no'], answer: 0, kind: 'literal', targets: ['te.form.future.3pl'] },
    ],
  },
  {
    id: 'u11a-a', unit: 'u11a', kind: 'micro', title: 'Declining',
    context: 'A colleague suggests the park tomorrow.',
    lines: [
      ['A', 'Meeru repu park ki velthaaraa?', 'Will you go to the park tomorrow?'],
      ['B', 'Ledu, nenu repu park ki vellanu. Nenu intiki velthaanu.', "No, I won't go to the park tomorrow. I'll go home."],
    ],
    questions: [
      { prompt: 'Will B go to the park?', options: ['no', 'yes'], answer: 0, kind: 'literal', targets: ['te.neg.future.1sg'] },
      { prompt: 'Vellanu or vellaanu: which means "I won\'t go"?', options: ['vellanu (short a)', 'vellaanu (long aa)'], answer: 0, kind: 'transfer', targets: ['te.neg.future.1sg', 'te.form.past.1sg'] },
    ],
  },
  {
    id: 'u11a-b', unit: 'u11a', kind: 'micro', title: 'Went, will, won\'t',
    context: 'A friend asks about the gym.',
    lines: [
      ['A', 'Nuvvu ninna gym ki vellaavaa?', 'Did you go to the gym yesterday?'],
      ['B', 'Avunu, nenu ninna gym ki vellaanu. Repu vellanu.', "Yes, I went to the gym yesterday. Tomorrow I won't go."],
    ],
    questions: [
      { prompt: 'Will B go to the gym tomorrow?', options: ['no', 'yes'], answer: 0, kind: 'literal', targets: ['te.neg.future.1sg'] },
    ],
  },
  {
    id: 'u11b-a', unit: 'u11b', kind: 'micro', title: 'Plans change',
    context: 'Checking who is going tomorrow.',
    lines: [
      ['A', 'Athanu repu office ki velthaadaa?', 'Will he go to the office tomorrow?'],
      ['B', 'Ledu, athanu repu office ki velladu.', "No, he won't go to the office tomorrow."],
      ['A', 'Aame velthundaa?', 'Will she go?'],
      ['B', 'Ledu, aame velladhu. Vaallu velthaaru.', "No, she won't go. They will."],
    ],
    questions: [
      { prompt: 'Who will go?', options: ['they', 'he', 'she'], answer: 0, kind: 'literal', targets: ['te.form.future.3pl'] },
      { prompt: 'Which means "she won\'t go"?', options: ['velladhu', 'velladu', 'velthundi'], answer: 0, kind: 'literal', targets: ['te.neg.future.3f'] },
    ],
  },
  {
    id: 'u12a-a', unit: 'u12a', kind: 'micro', title: 'Did you call me?',
    context: 'Two friends sort out a missed call.',
    lines: [
      ['A', 'Nuvvu ninna naaku phone chesaavaa?', 'Did you call me yesterday?'],
      ['B', 'Avunu, nenu neeku phone chesaanu.', 'Yes, I called you.'],
      ['A', 'Nenu repu neeku message chesthaanu.', "I'll message you tomorrow."],
    ],
    questions: [
      { prompt: 'Who called whom?', options: ['B called A', 'A called B'], answer: 0, kind: 'literal', targets: ['te.case.recipient'] },
      { prompt: 'What will A do tomorrow?', options: ['message B', 'call B', 'help B'], answer: 0, kind: 'literal', targets: ['te.chunk.message', 'te.case.recipient'] },
    ],
  },
  {
    id: 'u12a-b', unit: 'u12a', kind: 'micro', title: 'Place or person?',
    context: 'Leaving work, a colleague checks in.',
    lines: [
      ['A', 'Meeru intiki velthunnaaraa?', 'Are you going home?'],
      ['B', 'Avunu. Repu meeku phone chesthaanu.', "Yes. I'll call you tomorrow."],
    ],
    questions: [
      { prompt: 'In "meeku phone chesthaanu", -ku marks…', options: ['the person being called', 'a place'], answer: 0, kind: 'transfer', targets: ['te.case.recipient', 'te.case.destination'] },
    ],
  },
  {
    id: 'u12b-a', unit: 'u12b', kind: 'micro', title: 'Help for us',
    context: 'A neighbour asks about the man next door.',
    lines: [
      ['A', 'Athanu ninna meeku help chesaadaa?', 'Did he help you (all) yesterday?'],
      ['B', 'Avunu, athanu maaku help chesaadu.', 'Yes, he helped us.'],
      ['A', 'Aame ippudu manaku vanta chesthondi.', "She's cooking for us (you and me) now."],
    ],
    questions: [
      { prompt: 'Is the neighbour (A) included in "maaku"?', options: ['no', 'yes'], answer: 0, kind: 'transfer', targets: ['te.pronoun.inclusive'] },
      { prompt: 'Who is she cooking for?', options: ['A and B together', 'only B', 'him'], answer: 0, kind: 'literal', targets: ['te.case.recipient', 'te.pronoun.inclusive'] },
    ],
  },
  {
    id: 'u13a-a', unit: 'u13a', kind: 'micro', title: 'In the photo',
    context: 'Looking at a family photo: one man is close, one is far.',
    lines: [
      ['A', 'Ithanu ekkadiki velthunnaadu?', 'Where is this man going?'],
      ['B', 'Ithanu office ki velthunnaadu. Athanu intiki velthunnaadu.', 'This man is going to the office. That man is going home.'],
      ['A', 'Repu nenu athaniki phone chesthaanu.', "Tomorrow I'll call that man."],
    ],
    questions: [
      { prompt: 'Who is going home?', options: ['that man', 'this man'], answer: 0, kind: 'literal', targets: ['te.ref.proximal'] },
      { prompt: 'Who will A call?', options: ['that man', 'this man'], answer: 0, kind: 'literal', targets: ['te.case.recipient', 'te.ref.proximal'] },
    ],
  },
  {
    id: 'u13a-b', unit: 'u13a', kind: 'micro', title: 'A trip',
    context: 'Talking about a friend you both know.',
    lines: [
      ['A', 'Thanu repu ekkadiki velthundi?', 'Where will she go tomorrow?'],
      ['B', 'Thanu repu Dallas ki velthundi.', "She'll go to Dallas tomorrow."],
    ],
    questions: [
      { prompt: 'Where is she going tomorrow?', options: ['Dallas', 'the office', 'home'], answer: 0, kind: 'literal', targets: ['te.lex.thanu', 'te.form.future.3f'] },
    ],
  },
  {
    id: 'u13b-a', unit: 'u13b', kind: 'micro', title: 'This woman, that woman',
    context: 'At a party: one woman next to you, one across the room.',
    lines: [
      ['A', 'Eeme ippudu emi chesthondi?', 'What is this woman doing now?'],
      ['B', 'Eeme vanta chesthondi. Aame phone chesthondi.', 'This woman is cooking. That woman is making a call.'],
      ['A', 'Nenu eemeki help chesthaanu.', "I'll help this woman."],
    ],
    questions: [
      { prompt: 'Who is cooking?', options: ['the woman nearby', 'the woman across the room'], answer: 0, kind: 'literal', targets: ['te.ref.proximal'] },
      { prompt: 'Who will A help?', options: ['the woman nearby', 'the woman across the room'], answer: 0, kind: 'literal', targets: ['te.case.recipient', 'te.ref.proximal'] },
    ],
  },
  {
    id: 'u13c-a', unit: 'u13c', kind: 'micro', title: 'Two groups',
    context: 'Guests are leaving a party.',
    lines: [
      ['A', 'Veellu ekkadiki velthunnaaru?', 'Where are these people going?'],
      ['B', 'Veellu intiki velthunnaaru. Vaallu park ki velthunnaaru.', 'These people are going home. Those people are going to the park.'],
      ['A', 'Memu ippudu veellaki vanta chesthunnaamu.', "We're cooking for these people now."],
    ],
    questions: [
      { prompt: 'Who is going to the park?', options: ['the people over there', 'the people here'], answer: 0, kind: 'literal', targets: ['te.ref.proximal'] },
      { prompt: 'Who is the cooking for?', options: ['the people here', 'the people over there'], answer: 0, kind: 'literal', targets: ['te.case.recipient', 'te.ref.proximal'] },
    ],
  },
  {
    id: 'c03', unit: 'u03', kind: 'cumulative', title: 'A busy evening',
    context: 'Everything from units 1–3 in one scene.',
    lines: [
      ['A', 'Meeru ekkadiki velthunnaaru?', 'Where are you going?'],
      ['B', 'Nenu intiki velthunnaanu. Aame vanta chesthondi.', "I'm going home. She's cooking."],
      ['A', 'Athanu emi chesthunnaadu?', 'What is he doing?'],
      ['B', 'Athanu phone chesthunnaadu.', "He's making a call."],
    ],
    questions: [
      { prompt: 'Who is cooking?', options: ['she', 'he', 'B'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3f'] },
      { prompt: 'What is he doing?', options: ['making a call', 'cooking', 'going home'], answer: 0, kind: 'literal', targets: ['te.form.progressive.3m'] },
    ],
  },
  {
    id: 'c05', unit: 'u05', kind: 'cumulative', title: 'Who is going?',
    context: 'Units 4–5: we, they, and not.',
    lines: [
      ['A', 'Vaallu park ki velthunnaaraa?', 'Are they going to the park?'],
      ['B', 'Ledu, vaallu vellatledu. Memu park ki velthunnaamu.', "No, they aren't going. We're going to the park."],
      ['A', 'Manamu gym ki velthunnaamaa?', 'Are we (you and me) going to the gym?'],
      ['B', 'Ledu, manamu intiki velthunnaamu.', "No, we're going home."],
    ],
    questions: [
      { prompt: 'Who is going to the park?', options: ['B and others', 'they', 'A and B'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1pl', 'te.pronoun.inclusive'] },
      { prompt: 'Where are A and B going?', options: ['home', 'to the gym', 'to the park'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1pl'] },
    ],
  },
  {
    id: 'c07', unit: 'u07', kind: 'cumulative', title: 'Yesterday, all of us',
    context: 'Units 6–7: the past for everyone.',
    lines: [
      ['A', 'Meeru ninna emi chesaaru?', 'What did you do yesterday?'],
      ['B', 'Nenu ninna office ki vellaanu. Aame vanta chesindi.', 'I went to the office yesterday. She cooked.'],
      ['A', 'Vaallu ekkadiki vellaaru?', 'Where did they go?'],
      ['B', 'Vaallu park ki vellaaru.', 'They went to the park.'],
    ],
    questions: [
      { prompt: 'Who cooked?', options: ['she', 'B', 'they'], answer: 0, kind: 'literal', targets: ['te.form.past.3f'] },
      { prompt: 'Where did they go?', options: ['to the park', 'to the office', 'home'], answer: 0, kind: 'literal', targets: ['te.form.past.3pl'] },
    ],
  },
  {
    id: 'c10', unit: 'u10', kind: 'cumulative', title: 'Didn\'t, will',
    context: 'Units 8–10: what didn\'t happen and what will.',
    lines: [
      ['A', 'Athanu ninna gym ki vellaadaa?', 'Did he go to the gym yesterday?'],
      ['B', 'Ledu, athanu vellaledu. Repu velthaadu.', "No, he didn't go. He'll go tomorrow."],
      ['A', 'Manamu repu emi chesthaamu?', 'What will we do tomorrow?'],
      ['B', 'Manamu repu vanta chesthaamu.', "We'll cook tomorrow."],
    ],
    questions: [
      { prompt: 'When will he go to the gym?', options: ['tomorrow', 'yesterday', 'now'], answer: 0, kind: 'literal', targets: ['te.form.future.3m', 'te.neg.past'] },
      { prompt: 'What will A and B do tomorrow?', options: ['cook', 'go to the gym', 'go home'], answer: 0, kind: 'literal', targets: ['te.form.future.1pl'] },
    ],
  },
  {
    id: 'c12', unit: 'u12a', kind: 'cumulative', title: 'Call or message?',
    context: 'Units 11–12: won\'t, and who you call.',
    lines: [
      ['A', 'Meeru repu naaku phone chesthaaraa?', 'Will you call me tomorrow?'],
      ['B', 'Ledu, nenu repu phone cheyanu. Meeku message chesthaanu.', "No, I won't call tomorrow. I'll message you."],
    ],
    questions: [
      { prompt: 'What will B do?', options: ['message A', 'call A', 'nothing'], answer: 0, kind: 'literal', targets: ['te.case.recipient', 'te.neg.future.1sg'] },
    ],
  },
  {
    id: 'u14-a', unit: 'u14', kind: 'recap', title: 'A whole week',
    context: 'Everything in Lesson 1: yesterday, now, tomorrow, won\'t, and calling someone.',
    lines: [
      ['A', 'Nuvvu ninna ekkadiki vellaavu?', 'Where did you go yesterday?'],
      ['B', 'Nenu ninna office ki vellaanu. Ippudu intiki velthunnaanu.', "I went to the office yesterday. Now I'm going home."],
      ['A', 'Repu emi chesthaavu?', 'What will you do tomorrow?'],
      ['B', 'Repu nenu vanta chesthaanu. Gym ki vellanu.', "Tomorrow I'll cook. I won't go to the gym."],
      ['A', 'Nenu repu neeku phone chesthaanu.', "I'll call you tomorrow."],
    ],
    questions: [
      { prompt: 'Where is B going now?', options: ['home', 'to the office', 'to the gym'], answer: 0, kind: 'literal', targets: ['te.form.progressive.1sg'] },
      { prompt: 'What won\'t B do tomorrow?', options: ['go to the gym', 'cook', 'go home'], answer: 0, kind: 'literal', targets: ['te.neg.future.1sg'] },
      { prompt: 'Who will call whom?', options: ['A will call B', 'B will call A'], answer: 0, kind: 'literal', targets: ['te.case.recipient'] },
    ],
  },
]
