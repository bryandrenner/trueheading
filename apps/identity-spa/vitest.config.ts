import {
  componentProject,
  unitProject,
} from '@bryandrenner/browser-testing/vitest-projects'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({ test: { projects: [unitProject, componentProject()] } }),
)
