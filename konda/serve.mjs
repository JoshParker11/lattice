// Serves Konda locally: node serve.mjs [port]   →   http://localhost:5183
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { execFile } from 'node:child_process'

const ROOT = import.meta.dirname
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 5183)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' }

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const file = path.normalize(path.join(ROOT, url === '/' ? 'index.html' : url))
    const relative = path.relative(ROOT, file).split(path.sep).join('/')
    if (!/^(index\.html|styles\.css|src\/[\w-]+\.js|data\/konda\.json)$/.test(relative)) {
      res.writeHead(403).end()
      return
    }
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404).end('Not found')
        return
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
      res.end(buf)
    })
  })
  .listen(PORT, '127.0.0.1', () => {
    const url = `http://localhost:${PORT}`
    console.log(`Konda: ${url} — keep this window open while studying.`)
    if (process.argv.includes('--open')) {
      if (process.platform === 'win32') {
        execFile('cmd.exe', ['/d', '/c', 'start', 'msedge', url], (err) => {
          if (err) console.error(`Could not launch Edge. Open ${url} manually.`, err.message)
        })
      } else if (process.platform === 'darwin') {
        // Edge has the natural Telugu voices; fall back to the default browser if it isn't installed.
        execFile('open', ['-a', 'Microsoft Edge', url], (err) => {
          if (!err) return
          console.log('Microsoft Edge not found; opening your default browser. Edge gives the best Telugu voices.')
          execFile('open', [url], (err2) => {
            if (err2) console.error(`Could not open a browser. Open ${url} manually.`, err2.message)
          })
        })
      } else {
        execFile('xdg-open', [url], (err) => {
          if (err) console.error(`Could not open a browser. Open ${url} manually.`, err.message)
        })
      }
    }
  })
