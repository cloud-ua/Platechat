import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  plugins: [react({ jsxRuntime: 'classic' }), viteSingleFile()],
  build: { outDir: 'dist', rollupOptions: { external: ['react', 'react-dom/client'], output: { format: 'iife', globals: { react: 'React', 'react-dom/client': 'ReactDOM' } } } }
})
