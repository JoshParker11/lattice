// Builds the study sets and quest lines for the two media sources (the Telugu history video and
// the song) from the analysis kept in local-data/ (gitignored):
//
//   npx tsx scripts/media-sets.ts
//
// Writes content/sets/<id>/set.json and quests.json. Only single words, their glosses and how often
// they occur go into the repo: never transcript sentences or lyrics.
//
// Video: the chronicle planner's vocabulary (dungeon/tools/ingest/plan.mjs --json). Words in 3+
// chapters are the core; then, chapter by chapter, the words that bring that chapter to 80%
// coverage (an A). Song: the hand-made lexicon in annotations.json, with Telugu script below.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { itemIdFor } from '../src/lib/identity'
import type { ContentItem, QuestLine, QuestStep } from '../src/lib/types'

/** The video's retelling tasks: chapters grouped so each is a sensible 6–8 minute retell. */
const RETELLS = [
  { id: 'retell-1', label: '1–3' },
  { id: 'retell-2', label: '4–6' },
  { id: 'retell-3', label: '7–8' },
  { id: 'retell-4', label: '9–10' },
]

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'local-data/isle-sources')
const word = (target: string, rom: string, en: string): ContentItem => ({ id: itemIdFor('te', 'word', target, rom), kind: 'word', lang: 'te', target, rom, en })

function write(id: string, title: string, date: string, notes: string, items: ContentItem[], line: QuestLine) {
  const dir = path.join(ROOT, 'content/sets', id)
  fs.mkdirSync(dir, { recursive: true })
  // Keep a YouTube link you've already added.
  const qf = path.join(dir, 'quests.json')
  const old = fs.existsSync(qf) ? (JSON.parse(fs.readFileSync(qf, 'utf8')) as QuestLine) : undefined
  if (line.source && old?.source?.url) line.source.url = old.source.url
  fs.writeFileSync(path.join(dir, 'set.json'), JSON.stringify({ set: { id, title, lang: 'te', date, notes }, items }, null, 2) + '\n')
  fs.writeFileSync(path.join(dir, 'quests.json'), JSON.stringify(line, null, 2) + '\n')
  console.log(`${id}: ${items.length} words, ${line.steps.length} steps`)
}

const ids = (xs: ContentItem[]) => xs.map((x) => x.id)
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// ── The video ───────────────────────────────────────────────────────────────

function video() {
  const id = 'vidya-telugu-history'
  const tmp = path.join(os.tmpdir(), `${id}-plan.json`)
  execFileSync('node', [path.join(ROOT, 'dungeon/tools/ingest/plan.mjs'), path.join(SRC, 'src/game/sources', `${id}.js`), '--json', tmp], { stdio: 'ignore' })
  const plan = JSON.parse(fs.readFileSync(tmp, 'utf8'))
  const notes = JSON.parse(fs.readFileSync(path.join(SRC, 'sources', id, 'annotations.json'), 'utf8'))
  const meta = JSON.parse(fs.readFileSync(path.join(SRC, 'sources', id, 'meta.json'), 'utf8'))

  type V = { ro: string; te: string; en: string; n: number; where: number[] }
  const vocab: V[] = plan.vocab.map(([ro, te, en, n, where]: [string, string, string, number, number[]]) => ({ ro, te, en, n, where }))
  const chapters: { title: string; titleRo: string; summary: string }[] = notes.chambers
  const running: number[] = plan.chambers.map((c: { running: number }) => c.running)

  const chosen = new Set<string>()
  const core = vocab.filter((v) => v.where.filter(Boolean).length >= 3).sort((a, b) => b.n - a.n)
  core.forEach((v) => chosen.add(v.ro))
  const perChapter = chapters.map((_, ci) => {
    const total = running[ci]
    let have = vocab.filter((v) => chosen.has(v.ro)).reduce((a, v) => a + v.where[ci], 0)
    const add: V[] = []
    const cands = vocab.filter((v) => v.where[ci] && !chosen.has(v.ro)).sort((a, b) => b.where[ci] - a.where[ci] || b.n - a.n)
    for (const v of cands) {
      if (have / total >= 0.8) break
      add.push(v)
      chosen.add(v.ro)
      have += v.where[ci]
    }
    return add
  })

  const item = (v: V) => word(v.te, v.ro, v.en)
  const coreItems = core.map(item)
  const chapterItems = perChapter.map((vs) => vs.map(item))
  const all = [...coreItems, ...chapterItems.flat()]
  const weights = Object.fromEntries(vocab.filter((v) => chosen.has(v.ro)).map((v) => [item(v).id, v.n]))

  const steps: QuestStep[] = [
    {
      id: 'watch',
      title: 'Watch it once',
      text: 'Watch the whole thing with English subtitles, no pausing. Just get the story; the words come after.',
      manual: true,
      link: `source/${id}`,
    },
    {
      id: 'core',
      title: 'The words that run through it',
      text: `The ${coreItems.length} words that turn up in three or more chapters. Together they're over a third of everything said.`,
      pool: { kind: 'word', ids: ids(coreItems) },
      level: 'settled',
      share: 0.8,
    },
    ...chapters.map(
      (c, ci): QuestStep => ({
        id: `ch${ci + 1}`,
        title: `${ci + 1} · ${c.title}`,
        text: `${c.summary} ${chapterItems[ci].length} more words take this chapter to an A (80% of its words).`,
        pool: { kind: 'word', ids: ids(chapterItems[ci]) },
        level: 'settled',
        share: 0.8,
      }),
    ),
    {
      id: 'rewatch',
      title: 'Watch again, in Telugu',
      text: 'Watch it again with Telugu subtitles (or none). Pause at the end of each chapter and say what happened, out loud, in whatever Telugu you have.',
      manual: true,
      link: `source/${id}`,
    },
    // Retell it out loud with the speaking agent (content/sets/<id>/speaking.json, written by hand).
    ...RETELLS.map((r) => ({ id: `speak-${r.id}`, title: `Speak: retell ${r.label}`, text: `Retell chapters ${r.label} to your speaking agent in your own Telugu, then answer its questions.`, speak: r.id })),
    {
      id: 'anchor',
      title: 'Anchor the chronicle',
      text: 'Most of these words anchored (a week or more each way). By then the video is an A: four words in five, understood.',
      pool: { kind: 'word', ids: ids(all) },
      level: 'anchored',
      share: 0.75,
    },
  ]
  const line: QuestLine = {
    title: meta.titleEn,
    finish: { by: 'coverage', anchored: 0.6, fairWinds: 0.8 },
    coverage: { total: plan.total, weights },
    source: {
      kind: 'video',
      url: '',
      by: meta.channel,
      minutes: Math.round(meta.durationSec / 60),
      parts: chapters.map((c) => ({ title: c.title, sub: capital(c.titleRo), text: c.summary })),
    },
    steps,
  }
  write(id, meta.titleEn, '2026-12-07T00:01:00.000Z', `${meta.channel}, about ${line.source!.minutes} minutes. Words only (no transcript).`, all, line)
}

// ── The song ────────────────────────────────────────────────────────────────

/** Telugu script and Lattice romanization (th = త, t = ట, dh = ద) for the song's words. */
export const SONG_TE: Record<string, [string, string]> = {
  nela: ['నెల', 'nela'],
  raaju: ['రాజు', 'raaju'],
  ila: ['ఇల', 'ila'],
  raani: ['రాణి', 'raani'],
  kalipindi: ['కలిపింది', 'kalipindhi'],
  kada: ['కదా', 'kadhaa'],
  siri: ['సిరి', 'siri'],
  vennela: ['వెన్నెల', 'vennela'],
  doorama: ['దూరమా', 'dhooramaa'],
  teeramai: ['తీరమై', 'theeramai'],
  cheruma: ['చేరుమా', 'cherumaa'],
  nadiraatiri: ['నడిరాతిరి', 'nadiraathiri'],
  tera: ['తెర', 'thera'],
  terachi: ['తెరచి', 'therachi'],
  nadi: ['నది', 'nadhi'],
  nidura: ['నిదుర', 'nidhura'],
  magata: ['మగత', 'magatha'],
  marachi: ['మరచి', 'marachi'],
  udayinchinadaa: ['ఉదయించినదా', 'udhayinchinadhaa'],
  kuluku: ['కులుకు', 'kuluku'],
  cheli: ['చెలి', 'cheli'],
  modati: ['మొదటి', 'modhati'],
  kala: ['కల', 'kala'],
  tana: ['తన', 'thana'],
  navvu: ['నవ్వు', 'navvu'],
  taluku: ['తళుకు', 'thaluku'],
  champa: ['చంప', 'champa'],
  chamaku: ['చమకు', 'chamaku'],
  muvva: ['మువ్వ', 'muvva'],
  jhanaku: ['ఝణకు', 'jhanaku'],
  sari: ['సరి', 'sari'],
  kotta: ['కొత్త', 'koththa'],
  antati: ['అంతటి', 'anthati'],
  naa: ['నా', 'naa'],
  annadi: ['అన్నది', 'annadhi'],
  ee: ['ఈ', 'ee'],
  sharada: ['శరద', 'sharadha'],
  raatiri: ['రాతిరి', 'raathiri'],
  milamilaa: ['మిలమిలా', 'milamilaa'],
  kannu: ['కన్ను', 'kannu'],
  kanugoni: ['కనుగొని', 'kanugoni'],
  accheruvu: ['అచ్చెరువు', 'accheruvu'],
  murisi: ['మురిసి', 'murisi'],
  sundari: ['సుందరి', 'sundhari'],
  evvaru: ['ఎవ్వరు', 'evvaru'],
  raaru: ['రారు', 'raaru'],
  srushti: ['సృష్టి', 'srushti'],
  addamu: ['అద్దము', 'addhamu'],
  choopu: ['చూపు', 'choopu'],
  puttinademo: ['పుట్టినదేమో', 'puttinadhemo'],
  naari: ['నారి', 'naari'],
  sukumari: ['సుకుమారి', 'sukumaari'],
  idi: ['ఇది', 'idhi'],
  ningi: ['నింగి', 'ningi'],
  jarigina: ['జరిగిన', 'jarigina'],
  parichayam: ['పరిచయం', 'parichayam'],
  cheradaati: ['చెరదాటి', 'cheradhaati'],
  velugu: ['వెలుగు', 'velugu'],
  chustunna: ['చూస్తున్న', 'choosthunna'],
  sarisaati: ['సరిసాటి', 'sarisaati'],
  yeda: ['ఎద', 'yedha'],
  meeti: ['మీటి', 'meeti'],
  palakaristunna: ['పలకరిస్తున్న', 'palakaristhunna'],
  priyamaara: ['ప్రియమార', 'priyamaara'],
  gamanistu: ['గమనిస్తూ', 'gamanisthoo'],
  pulakaristondi: ['పులకరిస్తోంది', 'pulakaristhondhi'],
  yaamini: ['యామిని', 'yaamini'],
  oosu: ['ఊసు', 'oosu'],
  viraboose: ['విరబూసే', 'viraboose'],
  aasha: ['ఆశ', 'aasha'],
  navaraatiri: ['నవరాతిరి', 'navaraathiri'],
  poosina: ['పూసిన', 'poosina'],
  vekuva: ['వేకువ', 'vekuva'],
  rekha: ['రేఖ', 'rekha'],
  raasindi: ['రాసింది', 'raasindhi'],
  navala: ['నవల', 'navala'],
  mounam: ['మౌనం', 'mounam'],
  mamata: ['మమత', 'mamatha'],
  madhuram: ['మధురం', 'madhuram'],
  kavita: ['కవిత', 'kavitha'],
  tudicherani: ['తుదిచేరని', 'thudhicherani'],
  kaburu: ['కబురు', 'kaburu'],
  kadilenu: ['కదిలెను', 'kadhilenu'],
  katha: ['కథ', 'katha'],
  repu: ['రేపు', 'repu'],
  munnudi: ['మున్నుడి', 'munnudi'],
  ani: ['అని', 'ani'],
  evaraina: ['ఎవరైనా', 'evarainaa'],
  ledu: ['లేదు', 'ledhu'],
  adelaago: ['అదెలాగో', 'adhelaago'],
  tochane: ['తోచనే', 'thochane'],
  maata: ['మాట', 'maata'],
  ipude: ['ఇప్పుడే', 'ippude'],
  manasaina: ['మనసైన', 'manasaina'],
  dorikindi: ['దొరికింది', 'dhorikindhi'],
  santosham: ['సంతోషం', 'santhosham'],
  sarasana: ['సరసన', 'sarasana'],
  sankocham: ['సంకోచం', 'sankocham'],
  merisina: ['మెరిసిన', 'merisina'],
  aa: ['ఆ', 'aa'],
  rendu: ['రెండు', 'rendu'],
  minchina: ['మించిన', 'minchina'],
  paravasha: ['పరవశ', 'paravasha'],
  leela: ['లీల', 'leela'],
  kaadani: ['కాదని', 'kaadhani'],
  anagalamaa: ['అనగలమా', 'anagalamaa'],
  kadile: ['కదిలే', 'kadhile'],
  varusana: ['వరుసన', 'varusana'],
  tama: ['తమ', 'thama'],
  tadisinaa: ['తడిసినా', 'thadisinaa'],
  gata: ['గత', 'gatha'],
  janma: ['జన్మ', 'janma'],
  podavuna: ['పొడవున', 'podavuna'],
  dachina: ['దాచిన', 'dhaachina'],
  daaham: ['దాహం', 'dhaaham'],
  veeru: ['వీరు', 'veeru'],
}

function song() {
  const id = 'song-nela-raaju'
  const a = JSON.parse(fs.readFileSync(path.join(SRC, 'sources', id, 'annotations.json'), 'utf8'))
  type L = { key: string; gloss: string; counts: number[]; tag: string }
  const lex: L[] = a.lexicon.map(([key, , gloss, counts, tag]: [string, string, string, number[], string]) => ({ key, gloss, counts, tag }))
  const SECTIONS: string[] = a.sections.map((s: { id: string }) => s.id)
  const sum = (xs: number[]) => xs.reduce((p, x) => p + x, 0)
  // Grading counts every running word except names and cries of delight.
  const total = sum(lex.filter((l) => l.tag !== 'n' && l.tag !== 'x').map((l) => sum(l.counts)))
  const learn = lex.filter((l) => SONG_TE[l.key])
  const missing = lex.filter((l) => !SONG_TE[l.key] && 'wfi'.includes(l.tag)).map((l) => l.key)
  if (missing.length) console.log(`song: left out (gloss to check first): ${missing.join(', ')}`)
  const item = (l: L) => word(SONG_TE[l.key][0], SONG_TE[l.key][1], l.gloss)

  const R = SECTIONS.indexOf('R')
  const refrain = learn.filter((l) => l.counts[R] > 0).sort((x, y) => y.counts[R] - x.counts[R])
  const rest = learn.filter((l) => !refrain.includes(l))
  const bySection = SECTIONS.map((_, si) => (si === R ? [] : rest.filter((l) => l.counts.findIndex(Boolean) === si)))
  const sectionItems = bySection.map((ls) => ls.map(item))
  const refrainItems = refrain.map(item)
  const all = [...refrainItems, ...sectionItems.flat()]
  const weights = Object.fromEntries(learn.map((l) => [item(l).id, sum(l.counts)]))

  const parts = a.sections.map((s: { id: string; title: string }) => s)
  const steps: QuestStep[] = [
    {
      id: 'listen',
      title: 'Listen once',
      text: 'Listen to the whole song with a translation beside you. Get the picture: the moon as a king, the earth as his queen, a night that turns into dawn.',
      manual: true,
      link: `source/${id}`,
    },
    {
      id: 'refrain',
      title: 'The refrain',
      text: `The refrain comes round four times, so its ${refrainItems.length} words are a big share of the song. It's built on sound-words (taluku, chamaku, jhanaku): sparkle, flash and the jingle of anklet bells, each said twice.`,
      pool: { kind: 'word', ids: ids(refrainItems) },
      level: 'settled',
      share: 0.8,
    },
    {
      id: 'sing-refrain',
      title: 'Sing the refrain',
      text: 'Sing the refrain along with the track until you can do it without reading. Echo words are said twice, with a lift on the second.',
      manual: true,
      link: `source/${id}`,
    },
    ...parts
      .map((p: { id: string; title: string }, si: number): QuestStep | null =>
        si === R || !sectionItems[si].length
          ? null
          : {
              id: `part-${p.id}`,
              title: p.title,
              text: `The ${sectionItems[si].length} words this part brings in.`,
              pool: { kind: 'word', ids: ids(sectionItems[si]) },
              level: 'settled',
              share: 0.8,
            },
      )
      .filter(Boolean) as QuestStep[],
    {
      id: 'figures',
      title: 'The pictures in it',
      text: 'Go through the images with a tutor or a translation: the moon king and the earth queen, beauty that could be creation’s own mirror, a night that blossoms into dreams, and dawn writing the day out like a novel. Say what each picture means in your own words.',
      manual: true,
    },
    {
      id: 'speak-pictures',
      title: 'Speak: the pictures',
      text: "Describe the song's pictures to your speaking agent in your own Telugu: who the moon king and earth queen are, and what the night and the dawn do.",
      speak: 'song-pictures',
    },
    {
      id: 'anchor',
      title: 'Anchor the song',
      text: 'Most of its words anchored (a week or more each way). Then the song is yours: four in five of its words understood as you hear them.',
      pool: { kind: 'word', ids: ids(all) },
      level: 'anchored',
      share: 0.75,
    },
  ]
  const line: QuestLine = {
    title: 'Nela Raaju (song)',
    finish: { by: 'coverage', anchored: 0.8, fairWinds: 0.95 },
    coverage: { total, weights },
    source: { kind: 'song', url: '', by: '', minutes: 0, parts: parts.map((p: { title: string }) => ({ title: p.title, sub: '', text: '' })) },
    steps,
  }
  write(id, 'Nela Raaju (song)', '2026-12-07T00:00:00.000Z', 'Words only: no lyrics are stored. Telugu spellings written by hand from the romanized lyrics; a tutor should check them.', all, line)
}

// Only when run directly (scripts/reader.ts imports SONG_TE).
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  song()
  video()
}
