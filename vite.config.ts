import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  // relative asset paths so dist/ can be served from any folder or subpath
  base: './',
  plugins: [react()],
  // agent worktrees live under .claude/ and must not be picked up as tests
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
})
