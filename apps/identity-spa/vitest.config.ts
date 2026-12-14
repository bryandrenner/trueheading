import {
  componentProject,
  unitProject,
} from '@workspace/browser-testing/vitest-projects'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

export default mergeConfig(
  viteConfig,
  defineConfig({ test: { projects: [unitProject, componentProject()] } }),
)
