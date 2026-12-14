// Compile a standalone, local-only test copy. Skip environment files and
// substitute a disconnected client so no production configuration is bundled.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

const demo = process.argv.includes('--capture-demo')
const result = await build({
  configFile: false,
  mode: demo ? 'capture-demo' : 'production',
  envDir: false,
  publicDir: false,
  plugins: [
    react(),
    {
      name: 'workwindow-offline',
      enforce: 'pre',
      transform(code, id) {
        if (demo && id === resolve('src/main.jsx')) return "import '../scripts/capture-demo.js'\n" + code
      },
      load(id) {
        if (id === resolve('src/lib/supabase.js'))
          return `export const isSupabaseConfigured=()=>false
        export function getSupabaseClient(){throw new Error("Offline preview")}
        export function getSupabaseConfigError(){return 'Offline preview'}`
      },
    },
  ],
  define: { 'import.meta.env.VITE_WORKWINDOW_APPROVALS': '"false"' },
  build: {
    write: false,
    cssCodeSplit: false,
    rolldownOptions: {
      input: resolve('src/main.jsx'),
      output: { format: 'iife', codeSplitting: false },
    },
  },
})
const files = [result].flat().flatMap((r) => r.output)
const js = files.find((f) => f.type === 'chunk' && f.isEntry).code
const css = files.find((f) => f.fileName.endsWith('.css')).source
if (files.length !== 2 || !js || !css) throw new Error('Unexpected offline build output')
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'">
<title>WorkWindow · ${demo ? 'Capture demo' : 'Local preview'}</title>
<style>${css.replaceAll('</style', '<\\/style')}</style></head>
<body><div id="root"></div><script>${js.replaceAll('</script', '<\\/script')}</script></body></html>`
await mkdir('dist', { recursive: true })
await writeFile(demo ? 'dist/WorkWindow-Capture-Demo.html' : 'dist/WorkWindow-Local.html', html)
