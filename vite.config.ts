import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'
import path from 'node:path'

// Phone app build (mobile-app/build-apk.ps1): its own small entry, and the logo on screen while the code loads.
const phoneBuild = process.env.VITE_APP_SHELL === 'mobile'
const phoneSplash: Plugin = {
  name: 'phone-splash',
  transformIndexHtml: (html) =>
    // no Google Fonts request in the phone app: it holds back the first screen on a slow network
    html
      .replace(/ *<link[^>]*fonts\.(googleapis|gstatic)\.com[^>]*>\s*/g, '')
      .replace(
        '<div id="root"></div>',
        '<div id="root"><div style="position:fixed;inset:0;display:grid;place-items:center;background:#f2f7fe"><img src="/dexter-logo.png" alt="Dexter India" style="width:160px" /></div></div>',
      ),
}

export default defineConfig({
  plugins: [react(), tailwindcss(), ...(phoneBuild ? [phoneSplash] : [])],
  resolve: {
    alias: [
      ...(phoneBuild ? [{ find: /^@\/App$/, replacement: path.resolve(import.meta.dirname, 'src/mobile/PhoneApp.tsx') }] : []),
      { find: '@', replacement: path.resolve(import.meta.dirname, 'src') },
    ],
  },
  build: {
    rolldownOptions: {
      output: {
        // React and the router change rarely: in a file of their own, browsers keep them when a new version goes live.
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  server: { port: 5320, proxy: { '/api': { target: 'http://localhost:4310', changeOrigin: false } } },
})
