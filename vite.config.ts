import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { createDriveHandler, DEFAULT_ROOT } from './server/localDrive.ts'

/** Mounts the local drive API (server/localDrive.ts) on the dev server. */
function localDrive(): Plugin {
  return {
    name: 'lattice-local-drive',
    configureServer(server) {
      const root = DEFAULT_ROOT()
      const handle = createDriveHandler({ root })
      server.middlewares.use((req, res, next) => void handle(req, res, next))
      server.httpServer?.once('listening', () => server.config.logger.info(`  Lattice data folder: ${root}`))
    },
  }
}

export default defineConfig({
  base: process.env.LATTICE_BASE ?? '/',
  plugins: [react(), localDrive()],
  server: { port: 5173, host: 'localhost' },
  // The whole curriculum ships in the bundle (~170 KB gzipped); fine for a local app.
  build: { chunkSizeWarningLimit: 1200 },
})
