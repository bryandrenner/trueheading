import { expect, it } from 'vitest'

const MODULES = Object.keys(import.meta.glob('../src/components/*.tsx'))
const STORIES = '.stories.tsx'

// A story is what checks a component's accessibility, so one without any isn't checked.
it('gives each component a story', () => {
  const components = MODULES.filter((path) => !path.endsWith(STORIES))
  const withoutStories = components.filter(
    (path) => !MODULES.includes(path.replace(/\.tsx$/, STORIES)),
  )

  expect(components).not.toEqual([])
  expect(withoutStories, `Add a ${STORIES} file beside each of these`).toEqual(
    [],
  )
})
