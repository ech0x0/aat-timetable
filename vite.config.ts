import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // agent worktrees live under .claude/ and must not be picked up as tests
  test: { exclude: [...configDefaults.exclude, '.claude/**'] },
})
