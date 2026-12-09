// Curriculum tools.   npm run curriculum -- check
//
//   check   validate the curriculum graph, references and scope (exit 1 on errors)
//   stats   print counts only

import { checkCurriculum } from '../src/core/contentCheck'
import { CONTENT_SETS, CURRICULUM } from '../src/core/content'

const cmd = process.argv[2] ?? 'check'
const r = checkCurriculum(CURRICULUM, CONTENT_SETS)
console.log(Object.entries(r.stats).map(([k, v]) => `${k}: ${v}`).join(' · '))
if (cmd === 'check') {
  for (const w of r.warnings) console.log(`warning: ${w}`)
  for (const e of r.errors) console.error(`error: ${e}`)
  console.log(r.errors.length ? `${r.errors.length} error(s)` : 'Curriculum OK')
  process.exit(r.errors.length ? 1 : 0)
}
