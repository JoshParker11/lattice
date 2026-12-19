// Regenerates data/konda.json from the Lattice baseline working copy, using that copy's tsx.
//   npm run build-data                      (Lattice copy at ../lattice-baseline)
//   LATTICE_DIR=C:\path\to\lattice npm run build-data
import { spawnSync } from 'node:child_process'
import path from 'node:path'

const lattice = path.resolve(process.env.LATTICE_DIR ?? path.join(import.meta.dirname, '..', '..', 'lattice-baseline'))
const tsx = path.join(lattice, 'node_modules', '.bin', process.platform === 'win32' ? 'tsx.cmd' : 'tsx')
const r = spawnSync(tsx, [path.join(import.meta.dirname, 'build-data.ts')], { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, LATTICE_DIR: lattice } })
process.exit(r.status ?? 1)
