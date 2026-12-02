import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Content Security Policy for the production build. Only Google's sign-in
// library and the Sheets / Drive APIs are allowed to load or be called.
// (Not applied in dev: Vite's hot reload needs inline scripts.)
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "connect-src 'self' https://sheets.googleapis.com https://www.googleapis.com https://oauth2.googleapis.com https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "img-src 'self' data:",
  "base-uri 'self'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ')

function csp(): Plugin {
  return {
    name: 'lattice-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<!-- CSP -->', `<meta http-equiv="Content-Security-Policy" content="${CSP}">`),
  }
}

export default defineConfig({
  base: '/lattice/',
  plugins: [react(), csp()],
})
