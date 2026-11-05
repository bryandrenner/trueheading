import * as a11yAnnotations from '@storybook/addon-a11y/preview'
import { setProjectAnnotations } from '@storybook/react-vite'
import preview from '../.storybook/preview.ts'

// So that a story composed in a test runs as it does in Storybook, accessibility
// checks included. Addon Vitest does this itself for the stories.
setProjectAnnotations([a11yAnnotations, preview])
