import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the build works at a GitHub Pages sub-path such as /tithe-engine/.
  base: './',
  plugins: [react()],
  // React changes far less often than the game: its own file stays cached across deploys.
  build: {
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }] } },
    },
  },
  // Some tests play hours of game time; a slow machine or CI runner needs more than the 5 s default.
  test: { testTimeout: 90_000 },
})
