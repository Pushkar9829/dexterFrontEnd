import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import path from 'node:path'

const v1 = path.resolve(import.meta.dirname, '../src')

// v2 = new screens (MealJi Admin design system) on top of the existing Dexter data / API layer.
//   ~/…  → this app's own code
//   @/…  → the current frontend's src (data stores, API client, RBAC, auth flow) — business logic is shared, not copied
// The old Toast is swapped for an adapter that shows MealJi toasts.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: '@/components/ui/Toast', replacement: path.resolve(import.meta.dirname, 'src/legacy/toast.ts') },
      { find: /^@\//, replacement: `${v1}/` },
      { find: /^~\//, replacement: `${path.resolve(import.meta.dirname, 'src')}/` },
    ],
    // One React for both trees (files under ../src would otherwise resolve the repo root node_modules).
    dedupe: ['react', 'react-dom', 'react-router-dom', 'clsx', 'lucide-react'],
  },
  server: { port: 5320, proxy: { '/api': { target: 'http://localhost:4310', changeOrigin: false } }, fs: { allow: [path.resolve(import.meta.dirname, '..')] } },
})
