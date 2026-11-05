import { composeStory } from '@storybook/react-vite'
import { expect, it } from 'vitest'

// So that nothing can turn off the accessibility checks without failing here. If the
// stories' parameters stopped failing on a violation, every story would still pass.
it('fails a story with an accessibility violation', async () => {
  const InaccessibleStory = composeStory(
    // A button with no name, for assistive technology to announce.
    { render: () => <button type="button" /> },
    { title: 'Accessibility gate' },
  )

  await expect(InaccessibleStory.run()).rejects.toThrow(/button-name/)
})
