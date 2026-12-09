// Serves the built app (dist/) and the local drive API on one port, for daily use without the
// Vite dev server:  npm start   (or  npm run serve  after a build)
//   PORT=5173  LATTICE_DIR=<path to your Lattice folder>

import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { createDriveHandler, DEFAULT_ROOT } from './localDrive'

const port = Number(process.env.PORT ?? 5173)
const dist = path.resolve(process.cwd(), 'dist')
const root = DEFAULT_ROOT()
const drive = createDriveHandler({ root })

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('No build found. Run `npm run build` first (or `npm start`, which builds).')
  process.exit(1)
}

createServer((req, res) => {
  void drive(req, res, () => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html'
    let file = path.resolve(dist, rel)
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) file = path.join(dist, 'index.html')
    res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream')
    createReadStream(file).pipe(res)
  })
}).listen(port, '127.0.0.1', () => {
  console.log(`Lattice: http://localhost:${port}/`)
  console.log(`Data folder (local): ${root}`)
})
