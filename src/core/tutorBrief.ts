// A self-contained brief to paste into any AI chat (Muse, ChatGPT, Claude…) for extra
// conversation practice outside the app. It lists only what you've been taught, so the tutor
// stays within your level. Nothing comes back into Lattice: it's practice, not evidence.

import { activeContrasts, confusionProfiles, taughtSet, topConfusions } from './interleave'
import type { Mastery } from './mastery'
import type { Curriculum, LearnerState, Packet } from './types'

/** With the learner's evidence (`s`), the brief adds what to mix today and what tends to get mixed up. */
export function tutorBrief(cur: Curriculum, m: Mastery, p: Packet | null, s?: Pick<LearnerState, 'evidence'>, now = Date.now()): string {
  const taught = (id: string) => !!m.targets[id]?.introducedAt
  const words = Object.values(cur.lexemes).filter((l) => (l.kind === 'lexeme' || l.kind === 'chunk') && taught(l.id))
  const cells = Object.values(cur.cells).filter((c) => taught(c.id))
  const units = (p?.unitIds ?? []).map((id) => cur.units.find((u) => u.id === id)).filter((u) => u?.gate)
  const focus = units.at(-1)
  // Mixing: today's contrasts (or any with two taught alternatives), described by meaning, never by grammar name.
  const taughtAll = taughtSet(cur, m)
  const active = activeContrasts(cur, taughtAll)
  const pinned = (p?.interleave?.contrastIds ?? []).map((id) => cur.contrasts[id]).filter((c) => !!c && active.includes(c))
  const mix = (pinned.length ? pinned : active.slice(0, 2)).map((c) => ({ c, mbs: c.members.filter((x) => x.requires.every((t) => taughtAll.has(t))) }))
  const confusions = s ? topConfusions(cur, confusionProfiles(cur, s, now), 3) : []
  const mixing = mix.length
    ? [
        '## Mix it up',
        '',
        "Mix these unpredictably, so I have to choose each time. Don't tell me which one to use (no \"use the past\"): give the meaning or the situation (yesterday, right now, tomorrow; a friend or an elder) and let me pick. Don't go in a fixed pattern.",
        ...mix.map(({ c, mbs }) => `- ${c.label}: ${mbs.map((x) => x.label).join(' / ')}`),
        ...(confusions.length ? ['', 'I tend to mix these up, so give me a few more chances at them:', ...confusions.map((x) => `- ${x.expected.label} (I sometimes say ${x.observed.label} instead)`)] : []),
        '',
        'At the end, also tell me which of these I mixed up, if any.',
        '',
      ]
    : []
  const models = Object.values(cur.inputs)
    .filter((x) => units.some((u) => u!.id === x.unitId))
    .flatMap((x) => x.lines)
    .slice(0, 8)

  return [
    '# Telugu conversation practice',
    '',
    "I'm a beginner learning spoken Telugu. Please be my conversation partner for about 10 minutes.",
    '',
    '## How to talk with me',
    '',
    '- Use only the words and verb endings listed below. If you really need another word, give it once with its meaning, then carry on.',
    '- One short sentence or question at a time, then wait for my answer.',
    '- Write Telugu in romanization first, with the Telugu script after it in brackets.',
    '- Ask me things I can answer with these words: what I or other people are doing now, where we are going, yes/no questions.',
    "- When I make a mistake, say the corrected sentence once and keep going. Explain in English only if I ask, or if I make the same mistake twice.",
    "- Don't teach new grammar. If I ask what something means, answer briefly in English.",
    '- At the end, list up to three sentences I should practise, with corrections.',
    '',
    ...(focus
      ? ['## Focus today', '', `${focus.title}: ${focus.mission}.`, ...(focus.teach ? [`Rule: ${focus.teach.rule}`] : []), '']
      : []),
    '## Words I know',
    '',
    words.length ? words.map((l) => `- ${l.rom} (${l.te}): ${l.gloss}`).join('\n') : '- (none yet)',
    '',
    '## Verb endings I know',
    '',
    cells.length ? cells.map((c) => `- ${c.label}: ${c.forms.map((f) => f.rom).join(', ')}`).join('\n') : '- (none yet)',
    '',
    ...(models.length ? ['## Sentences from my lessons', '', ...models.map((l) => `- ${l.rom} (${l.te}): ${l.en}`), ''] : []),
    ...mixing,
  ].join('\n')
}
