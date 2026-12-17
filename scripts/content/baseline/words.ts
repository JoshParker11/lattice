// Lesson 4 (core words) as units, interleaved with Lesson 3 (building sentences).
//
// Pacing: a word unit is six new headwords, each practised in sentences built only from what is
// already taught (Lessons 1–2, earlier Lesson 3 structures, earlier words). Every candidate sentence
// is run through the build's own analyzer, so a word can't appear before the grammar it needs; words
// whose frames need a later structure (describing words before "it is X") simply wait. Each word is
// met in a model sentence, practised in one frame, checked in a *different* frame (a new sentence),
// and heard in a third: always the same word in a new context. Units mix kinds of word (a verb, a
// thing, a place, a describing word…) rather than six of a kind, which avoids the interference of
// learning near-synonyms side by side.

import { seededRandom, shuffled } from '../../../src/core/ids'
import type { Person } from '../../../src/core/types'
import { analyze, lexicon, questionForm, tokensOf } from '../lexicon'
import type { ExtraProbe, Line, UnitDef } from '../units'
import { verbForms } from './paradigm'
import type { VerbEntry, VocabEntry } from './types'

export type Word = { kind: 'vocab'; v: VocabEntry } | { kind: 'verb'; v: VerbEntry }
export const wordId = (w: Word) => w.v.id
const first = (en: string) => en.split(/[,;/(]/)[0].trim()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const article = (e: string) => (/^(a|an|the|some|my|your)\s/i.test(e) ? e : `${/^[aeiou]/i.test(e) ? 'an' : 'a'} ${e}`)
const isProper = (w: VocabEntry) => /^[A-Z]/.test(first(w.en)) && w.loanword
/** Plural or uncountable English: no "a" (clothes, money, rupees). */
const plural = (w: VocabEntry) => /[^su]s$/.test(first(w.en)) || /^(clothes|glasses|teeth|eyes)$/.test(first(w.en))
const mass = (w: VocabEntry) => /^(money|soap|change|rice|water|milk|salt|sugar|medicine|work|salary|food)$/.test(first(w.en))
const bare = (e: string) => e.replace(/^(a|an) /, '')
/** Nouns that aren't objects you can put somewhere: practised by talking about them. */
const ABSTRACT = new Set(['telugu', 'maata', 'prashna', 'peru', 'vayasu', 'pelli', 'dhaari', 'dhara', 'gaali', 'noppi', 'dhebba', 'paatalu', 'chillara'])
const ILLNESS = new Set(['jwaram', 'dhaggu', 'jalubu'])
const HAVE_ABSTRACT = new Set(['pani', 'udhyogam', 'jeetham', 'selavu'])

export interface Sentence {
  rom: string
  en: string
  hint?: string
  frame: string
}

/** Is everything this line uses already taught (or in `extra`)? Unknown words or later grammar → false. */
export type Known = (id: string) => boolean
export function usable(rom: string, known: Known): boolean {
  try {
    const a = analyze(rom)
    return [...a.lexemeIds, ...a.cellIds].every((t) => t.startsWith('te.loan.') || t.startsWith('te.morph.') || known(t))
  } catch {
    return false
  }
}

const vf = (v: VerbEntry, kind: string, p?: Person) => verbForms(v).find((f) => f.kind === kind && (!p || f.persons.includes(p)))?.rom
const q = (rom: string) => (lexicon.has(rom) && /[ui]$/.test(rom) ? questionForm(rom) : rom)

/** Candidate sentences for a word, most basic frames first. */
export function framesFor(w: Word): Sentence[] {
  const out: Sentence[] = []
  const add = (rom: string | undefined | false, en: string, frame: string, hint?: string) => {
    if (rom) out.push({ rom: cap(rom.trim()), en, frame, hint })
  }
  if (w.kind === 'verb') {
    const v = w.v
    const objs: [string, string][] = v.objects.length ? v.objects.map(([r, , e]) => [r, e]) : [['', '']]
    const place: [string, string][] = v.motion ? [['intiki', 'home'], ['office ki', 'to the office']] : []
    for (const [o, oe] of [...objs, ...place]) {
      const sp = (s: string) => (s ? ` ${s}` : '')
      add(`Nenu repu${sp(o)} ${vf(v, 'future', '1sg')}.`, `I'll ${v.en.base}${sp(oe)} tomorrow.`, 'future')
      add(`Athanu ninna${sp(o)} ${vf(v, 'past', '3m')}.`, `He ${v.en.past}${sp(oe)} yesterday.`, 'past')
      add(`Aame ippudu${sp(o)} ${vf(v, 'now', '3f')}.`, `She is ${v.en.ing}${sp(oe)} now.`, 'now')
      add(`Nuvvu repu${sp(o)} ${q(vf(v, 'future', '2sg') ?? '')}?`, `Will you ${v.en.base}${sp(oe)} tomorrow?`, 'question', 'you, informal')
      add(`Nenu${sp(o)} ${vf(v, "won't", '1sg')}.`, `I won't ${v.en.base}${sp(oe)}.`, "won't")
      add(`Vaallu ninna${sp(o)} ${v.negPast[0]}.`, `They didn't ${v.en.base}${sp(oe)} yesterday.`, "didn't")
      add(`Memu repu${sp(o)} ${vf(v, 'future', '1pl')}.`, `We'll ${v.en.base}${sp(oe)} tomorrow.`, 'future-we', 'we, not you')
      add(`Nenu${sp(o)} ${v.must[0]}.`, `I have to ${v.en.base}${sp(oe)}.`, 'must')
      add(`Nenu${sp(o)} ${vf(v, 'can', '1sg')}.`, `I can ${v.en.base}${sp(oe)}.`, 'can')
    }
    return out
  }
  const v = w.v
  const n = v.rom.toLowerCase()
  const e = first(v.en)
  const ae = isProper(v) ? e : plural(v) || mass(v) ? (v.enObj ?? e) : article(v.enObj ?? e)
  switch (v.frame) {
    case 'food':
      add(`Naaku ${n} ishtam.`, `I like ${v.enObj ?? e}.`, 'like')
      add(`Nenu ippudu ${n} thintunnaanu.`, `I'm eating ${v.enObj ?? e} now.`, 'eat')
      add(`Naaku ${n} kaavaali.`, `I want ${v.enObj ?? e}.`, 'want')
      add(`Memu ninna ${n} thinnaamu.`, `We ate ${v.enObj ?? e} yesterday.`, 'ate', 'we, not you')
      add(`Neeku ${n} ishtamaa?`, `Do you like ${v.enObj ?? e}?`, 'like-q', 'you, informal')
      add(`Naaku ${n} vaddhu.`, `I don't want ${v.enObj ?? e}.`, 'dont-want')
      break
    case 'drink':
      add(`Naaku ${n} kaavaali.`, `I want ${v.enObj ?? e}.`, 'want')
      add(`Naaku ${n} ishtam.`, `I like ${v.enObj ?? e}.`, 'like')
      add(`Meeku ${n} kaavaalaa?`, `Do you want ${v.enObj ?? e}?`, 'want-q', 'you, respectful')
      add(`Naaku ${n} vaddhu.`, `I don't want ${v.enObj ?? e}.`, 'dont-want')
      add(`Naa daggara ${n} ledu.`, `I don't have ${v.enObj ?? e}.`, 'have-neg')
      break
    case 'body': {
      // Body parts only ever hurt here: "to me the head is pain".
      const p = v.pred?.[0] ?? 'noppi ga undhi'
      const hurt = /s$|teeth|feet/.test(e) ? 'hurt' : 'hurts'
      add(`Naaku ${n} ${p}.`, `My ${e} ${hurt}.`, 'hurts')
      add(`Athaniki ${n} ${p}.`, `His ${e} ${hurt}.`, 'his')
      add(`Aameki ${n} ${p}.`, `Her ${e} ${hurt}.`, 'hers')
      add(`Neeku ${n} ${p.replace(/undhi$/, 'undhaa')}?`, `Does your ${e} hurt?`, 'q', 'you, informal')
      break
    }
    case 'thing': {
      if (n === 'vaana') {
        add('Bayata vaana vasthondi.', "It's raining outside.", 'now')
        add('Ninna vaana vacchindi.', 'It rained yesterday.', 'past')
        add('Repu vaana vasthundi.', 'It will rain tomorrow.', 'future')
        break
      }
      const about = () => {
        add(`Nenu ${n} gurinchi adigaanu.`, `I asked about the ${e}.`, 'asked-about')
        add(`Athanu ${n} gurinchi maatlaadaadu.`, `He talked about the ${e}.`, 'talked-about')
        add(`${n} gurinchi cheppandi.`, `Please tell me about the ${e}.`, 'tell-about')
      }
      if (ILLNESS.has(n)) {
        add(`Naaku ${n} undhi.`, `I have ${ae}.`, 'have')
        add(`Athaniki ${n} undhi.`, `He has ${ae}.`, 'he-has')
        add(`Aameki ${n} ledu.`, `She doesn't have ${ae}.`, 'not')
        add(`Neeku ${n} undhaa?`, `Do you have ${ae}?`, 'q', 'you, informal')
        break
      }
      if (HAVE_ABSTRACT.has(n)) {
        add(`Naaku ivvaala ${n} undhi.`, `I have ${bare(e)} today.`, 'have')
        add(`Athaniki ${n} ledu.`, `He doesn't have ${bare(e)}.`, 'not')
        add(`Neeku repu ${n} undhaa?`, `Do you have ${bare(e)} tomorrow?`, 'q', 'you, informal')
        about()
        break
      }
      if (ABSTRACT.has(n)) {
        about()
        break
      }
      add(`Naaku ${n} kaavaali.`, `I want ${ae}.`, 'want')
      add(`${n} ekkada undhi?`, `Where ${plural(v) ? 'are' : 'is'} the ${e}?`, 'where')
      // Things you have: naa daggara (the tutor's way); people and time take naaku.
      add(plural(v) || mass(v) ? `Naa daggara ${n} unnaayi.` : `Naa daggara oka ${n} undhi.`, `I have ${ae}.`, 'have')
      add(`Naa daggara ${n} ledu.`, `I don't have ${ae}.`, 'have-neg')
      add(`Idhi naa ${n}.`, `This is my ${e}.`, 'this-is')
      add(n !== 'table' && !plural(v) && `Naa ${n} table meedha undhi.`, `My ${e} is on the table.`, 'on')
      add(!plural(v) && `Naa ${n} intlo undhi.`, `My ${e} is at home.`, 'at-home')
      break
    }
    case 'place': {
      const to = v.to?.[0]
      const inn = v.in?.[0]
      const inside = /room|kitchen|town|village|country|garden|city/.test(e)
      const toEn = /home|house/.test(e) ? 'home' : isProper(v) ? `to ${e}` : `to the ${e}`
      const inEn = /home|house/.test(e) ? 'at home' : isProper(v) ? `in ${e}` : e === 'road' ? 'on the road' : `${inside ? 'in' : 'at'} the ${e}`
      add(to && `Nenu ippudu ${to} velthunnaanu.`, `I'm going ${toEn} now.`, 'go')
      add(inn && `Athanu ${inn} unnaadu.`, `He is ${inEn}.`, 'be-in')
      add(to && `Vaallu ninna ${to} vellaaru.`, `They went ${toEn} yesterday.`, 'went')
      add(!isProper(v) && `${n} ekkada undhi?`, `Where is the ${e}?`, 'where')
      add(inn && `Aame ${inn} ledu.`, `She isn't ${inEn}.`, 'not-in')
      add(to && `Nenu repu ${to} vellaali.`, `I have to go ${toEn} tomorrow.`, 'must')
      break
    }
    case 'person': {
      const g = v.gender === 'f' ? ['Aame', 'She'] : v.gender === 'm' ? ['Athanu', 'He'] : null
      add(!!g && `${g[0]} naa ${n}.`, g ? `${g[1]} is my ${e}.` : '', 'this-is')
      // One person you have: their own ending (Naaku oka thammudu unnaadu).
      add(!!g && !/s$/.test(e) && `Naaku oka ${n} ${v.gender === 'f' ? 'undhi' : 'unnaadu'}.`, `I have ${article(e)}.`, 'have')
      add(`Naa ${n} ki coffee ishtam.`, `My ${e} likes coffee.`, 'likes')
      add(`Nenu ninna naa ${n} ki phone chesaanu.`, `I called my ${e} yesterday.`, 'called')
      // Elders get the respectful -aaru; younger family by he / she.
      const young = /^(thammudu|chelli|koduku|koothuru|abbaayi|ammaayi|snehithudu)$/.test(n)
      const where = young && v.gender === 'm' ? 'unnaadu' : young && v.gender === 'f' ? 'undhi' : 'unnaaru'
      add(`Naa ${n} ekkada ${where}?`, `Where is my ${e}?`, 'where')
      add(`Nenu repu naa ${n} tho velthaanu.`, `I'll go with my ${e} tomorrow.`, 'with')
      break
    }
    case 'adjective':
      if (v.pred) {
        const p = v.pred[0]
        if (v.topic === 'feelings') {
          // Feelings belong to someone: "to me it is happy".
          add(`Naaku ${p}.`, `I feel ${e}.`, 'i-feel')
          add(`Aameki ${p}.`, `She feels ${e}.`, 'she-feels')
          add(`Vaallaki ${p}.`, `They feel ${e}.`, 'they-feel')
          add(`Athaniki ${p}.`, `He feels ${e}.`, 'he-feels')
          break
        }
        if (v.topic === 'weather') {
          add(`Ivvaala ${p}.`, `It's ${e} today.`, 'today')
          add(`Bayata ${p}.`, `It's ${e} outside.`, 'outside')
          add(`Ippudu ${p}.`, `It's ${e} now.`, 'now')
          break
        }
        add(`Idhi ${p}.`, `It's ${e}.`, 'it-is')
        add(`Adhi ${p}.`, `That's ${e}.`, 'that-is')
        add(`Ippudu ${p}.`, `It's ${e} now.`, 'now')
        if (/big|small|new|old|clean|far|near|nice|good|expensive|cheap|beautiful/.test(v.en)) add(`Naa illu ${p}.`, `My house is ${e}.`, 'house-is')
        if (/hot|cold|tast|sweet|good|nice|strong|spicy|salty|bad/.test(v.en)) add(`Ee coffee ${p}.`, `This coffee is ${e}.`, 'coffee-is')
      }
      break
    case 'time': {
      const weekday = /^[A-Z][a-z]+day$/.test(e)
      const adverbial = weekday || /^(today|tonight|now|right now|in the |at night|every |early|late|later|soon|day before|day after|this |next |last |always|sometimes|never|just)/i.test(v.en)
      if (!adverbial) {
        // A length of time: "for a week", "for an hour".
        const a = article(e)
        add(`Nenu oka ${n} pani chesaanu.`, `I worked for ${a}.`, 'worked')
        add(`Memu oka ${n} intlo unnaamu.`, `We were at home for ${a}.`, 'at-home', 'we, not you')
        add(`Athanu oka ${n} vanta chesaadu.`, `He cooked for ${a}.`, 'cooked')
        add(`Nenu oka ${n} wait chesaanu.`, `I waited for ${a}.`, 'waited')
        break
      }
      const t = weekday ? `on ${e}` : e
      const past = /yesterday|ago|last|before/.test(v.en)
      add(past ? `Nenu ${n} office ki vellaanu.` : `Nenu ${n} office ki velthaanu.`, past ? `I went to the office ${t}.` : `I'll go to the office ${t}.`, 'office')
      add(past ? `Vaallu ${n} vanta chesaaru.` : `Vaallu ${n} vanta chesthaaru.`, past ? `They cooked ${t}.` : `They'll cook ${t}.`, 'cook')
      add(past ? `Memu ${n} movies chusaamu.` : `Memu ${n} movies chusthaamu.`, past ? `We watched movies ${t}.` : `We'll watch movies ${t}.`, 'movies', 'we, not you')
      add(past ? `Aame ${n} intiki vellindi.` : `Aame ${n} intiki velthundi.`, past ? `She went home ${t}.` : `She'll go home ${t}.`, 'home')
      break
    }
    case 'number':
      add(`Naaku ${n} kaavaali.`, `I want ${e}.`, 'want')
      add(`Ravi ki ${n} kaavaali.`, `Ravi wants ${e}.`, 'ravi-wants')
      add(`Meeku ${n} kaavaalaa?`, `Do you want ${e}?`, 'want-q', 'you, respectful')
      break
    case 'adverb':
      if (n === 'ikkada' || n === 'akkada') {
        const en = n === 'ikkada' ? 'here' : 'there'
        add(`Ravi ${n} unnaadu.`, `Ravi is ${en}.`, 'be')
        add(`Naa phone ${n} undhi.`, `My phone is ${en}.`, 'thing')
        add(`Vaallu ${n} leru.`, `They aren't ${en}.`, 'not')
        add(`Amma ${n} undhaa?`, `Is Mom ${en}?`, 'q')
        break
      }
      if (n === 'konchem') {
        add('Naaku konchem coffee kaavaali.', 'I want a little coffee.', 'want')
        add('Nenu konchem thinnaanu.', 'I ate a little.', 'ate')
        add('Konchem nemmadiga maatlaadandi.', 'Please speak a little slowly.', 'slowly')
        add('Athanu konchem vanta chesaadu.', 'He cooked a little.', 'cooked')
        break
      }
      if (n === 'kalisi') {
        add('Memu kalisi vellaamu.', 'We went together.', 'went', 'we, not you')
        add('Vaallu kalisi pani chesthaaru.', 'They work together.', 'work')
        add('Manamu kalisi thindhaam.', "Let's eat together.", 'lets')
        add('Memu kalisi movies chusaamu.', 'We watched movies together.', 'movies', 'we, not you')
        break
      }
      add(`Athanu ${n} maatlaaduthaadu.`, `He speaks ${e}.`, 'speaks')
      add(`Nenu ${n} vanta chesaanu.`, `I cooked ${e}.`, 'cook')
      add(`Memu ${n} pani chesaamu.`, `We worked ${e}.`, 'worked', 'we, not you')
      add(`Aame ${n} raasindi.`, `She wrote ${e}.`, 'wrote')
      break
    case 'question':
      for (const [rom, en] of QUESTION_FRAMES[n] ?? []) add(rom, en, 'ask')
      break
    case 'doverb': {
      const x = tokensOf(v.rom).slice(0, -1).join(' ')
      const ev = v.enVerb ?? { base: e.replace(/^to /, ''), third: e, ing: e, past: e }
      add(`Nenu repu ${x} chesthaanu.`, `I'll ${ev.base} tomorrow.`, 'future')
      add(`Athanu ninna ${x} chesaadu.`, `He ${ev.past} yesterday.`, 'past')
      add(`Aame ippudu ${x} chesthondi.`, `She is ${ev.ing} now.`, 'now')
      add(`Nenu ${x} cheyanu.`, `I won't ${ev.base}.`, "won't")
      add(`Nenu ${x} cheyyaali.`, `I have to ${ev.base}.`, 'must')
      break
    }
    case 'phrase':
      add(v.rom, v.en, 'phrase')
      break
    case 'connector':
      break
  }
  return out
}

/** Question words: a few natural questions each (only those whose words are taught get used). */
const QUESTION_FRAMES: Record<string, [string, string][]> = {
  evaru: [['Athanu evaru?', 'Who is he?'], ['Aame evaru?', 'Who is she?'], ['Ninna evaru vacchaaru?', 'Who came yesterday?']],
  endhuku: [['Nuvvu endhuku vellaavu?', 'Why did you go?'], ['Meeru endhuku velthunnaaru?', 'Why are you going?'], ['Athanu endhuku raaledu?', "Why didn't he come?"]],
  entha: [['Idhi entha?', 'How much is this?'], ['Adhi entha?', 'How much is that?'], ['Coffee entha?', 'How much is the coffee?']],
  enni: [['Neeku enni kaavaali?', 'How many do you want?'], ['Meeku enni kaavaali?', 'How many do you want?']],
  enti: [['Idhi enti?', 'What is this?'], ['Adhi enti?', 'What is that?']],
  'enni gantalaki': [['Meeru enni gantalaki vasthaaru?', 'What time will you come?'], ['Bus enni gantalaki vasthundi?', 'What time will the bus come?'], ['Nuvvu enni gantalaki lesthaavu?', 'What time do you get up?']],
  'entha sepu': [['Nuvvu entha sepu untaavu?', 'How long will you stay?'], ['Meeru entha sepu unnaaru?', 'How long were you there?'], ['Athanu entha sepu untaadu?', 'How long will he stay?']],
  evari: [['Idhi evari phone?', 'Whose phone is this?'], ['Adhi evari car?', 'Whose car is that?'], ['Idhi evari bag?', 'Whose bag is this?']],
  evariki: [['Idhi evariki?', 'Who is this for?'], ['Nuvvu evariki phone chesaavu?', 'Who did you call?'], ['Coffee evariki kaavaali?', 'Who wants coffee?']],
}

export interface WordUnitInput {
  code: string
  words: Word[]
  known: Known
  /** Sentences already used anywhere (models, prompts): a check sentence must be new. */
  seen: Set<string>
}

const norm = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()
const glossOf = (w: Word) => (w.kind === 'verb' ? `to ${w.v.en.base}` : first(w.v.en))

/** The sentences a word can be practised in at this point (two at least, or it waits). */
export function usableFrames(w: Word, known: Known): Sentence[] {
  const own = (id: string) => id === wordId(w) || known(id)
  return framesFor(w).filter((s) => usable(s.rom, own))
}

/** One word unit: models, cards, and per word a practice sentence, a new-sentence check and a listening item. */
export function wordUnit({ code, words, known, seen }: WordUnitInput): UnitDef {
  const ids = words.map(wordId)
  const own = (id: string) => ids.includes(id) || known(id)
  const rand = seededRandom(code)
  const L = (rom: string, en: string): Line => ({ rom, en })
  const models: Line[] = []
  const extras: ExtraProbe[] = []
  const quote = (s: Sentence) => `“${s.en}”${s.hint ? ` (${s.hint})` : ''}`
  const lines = new Map<string, Sentence[]>()
  for (const w of words) lines.set(wordId(w), shuffled(framesFor(w).filter((s) => usable(s.rom, own) && !seen.has(norm(s.rom))), rand))
  const take = (w: Word, avoid: string[] = []) => {
    const xs = lines.get(wordId(w))!
    const i = xs.findIndex((s) => !avoid.includes(s.frame) && !seen.has(norm(s.rom)))
    const s = i >= 0 ? xs.splice(i, 1)[0] : xs.shift()
    if (s) seen.add(norm(s.rom))
    return s
  }
  const enOf = new Map<string, string>()
  for (const w of words) {
    const id = wordId(w)
    const isPhrase = w.kind === 'vocab' && w.v.frame === 'phrase'
    if (isPhrase) {
      const v = w.v as VocabEntry
      // A phrase is learned whole: say it, use it in its situation (new), and hear it.
      extras.push({ kind: 'produce', targets: [id], skill: 'production', tier: 'practice', expected: v.rom, en: v.en, prompt: `Say it in Telugu: “${first(v.en)}”` })
      if (v.situation && !seen.has(norm(v.rom))) extras.push({ kind: 'produce', targets: [id], skill: 'transfer', tier: 'holdout', expected: v.rom, en: v.en, prompt: `In Telugu: ${v.situation}` })
      else if (v.situation) extras.push({ kind: 'produce', targets: [id], skill: 'production', tier: 'practice', expected: v.rom, en: v.en, prompt: `In Telugu: ${v.situation}` })
      enOf.set(id, v.en)
      continue
    }
    const m = take(w)
    if (m) models.push(L(m.rom, m.en))
    const p = take(w, [m?.frame ?? ''])
    if (p) extras.push({ kind: 'produce', targets: [id], skill: 'production', tier: 'practice', expected: p.rom, en: p.en, prompt: `Say it in Telugu: ${quote(p)}` })
    const h = take(w, [m?.frame ?? '', p?.frame ?? ''])
    if (h) extras.push({ kind: 'produce', targets: [id], skill: 'transfer', tier: 'holdout', expected: h.rom, en: h.en, prompt: `New sentence, in Telugu: ${quote(h)}` })
    const l = take(w, [h?.frame ?? ''])
    if (l) enOf.set(id, l.en)
    if (l) extras.push({ kind: 'choice', targets: [id], skill: 'recognition', tier: 'practice', givenRom: l.rom, options: [l.en], shape: 'listen', prompt: 'Listen. What does it mean?' })
  }
  // Listening options: the right meaning first, then other sentences from this unit.
  const pool = [...enOf.values()]
  for (const x of extras)
    if (x.kind === 'choice' && x.options) {
      const wrong = shuffled(pool.filter((e) => e !== x.options![0]), rand).slice(0, 3)
      x.options = [x.options[0], ...wrong]
    }
  const titleWords = words.slice(0, 3).map((w) => w.v.rom).join(', ')
  const topics = [...new Set(words.map((w) => (w.kind === 'verb' ? 'actions' : w.v.topic)))]
  // Only words with a new-sentence check can be gated (the check needs one per word).
  const checked = ids.filter((id) => extras.some((x) => x.tier === 'holdout' && x.targets.includes(id)))
  return {
    code, title: `Words: ${titleWords}…`, mission: `Six new words (${topics.join(', ')}) in sentences you can already build`,
    goal: `Understand and say ${words.map((w) => w.v.rom).join(', ')}`,
    scenario: `New words, each used in a sentence you already know how to make, then in a new one.`,
    lex: ids, supported: [], targets: ids, gate: checked.length ? checked : null,
    rule: words.map((w) => `${w.v.rom} = ${glossOf(w)}`).join(' · '),
    points: words.map((w) => {
      const verb = w.kind === 'verb' ? ` (${vf(w.v, 'past', '1sg')} · ${vf(w.v, 'future', '1sg')} · ${vf(w.v, "won't", '1sg')})` : ''
      return `${w.v.rom}${verb}: ${glossOf(w)}`
    }),
    models: models.slice(0, 4),
    cards: words.map((w) => w.v.rom),
    probeCells: [], extras,
    capabilities: [],
    gateWindows: { recognition: { window: 4, correct: 3 }, production: { window: 4, correct: 3, shapes: 1 }, transfer: { window: 3, correct: 2 } },
  }
}
