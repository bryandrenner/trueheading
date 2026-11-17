import { readFileSync } from 'node:fs'
import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import PrivacyPolicy from '../src/pages/privacy.astro'
import Terms from '../src/pages/terms.astro'

// What the API asks users to accept, as its settings name it.
const apiSettings = JSON.parse(
  readFileSync(new URL('../../api/appsettings.json', import.meta.url), 'utf8'),
) as { Join: { TermsVersion: string; PrivacyPolicyVersion: string } }

async function render(page: typeof Terms): Promise<Document> {
  const container = await AstroContainer.create()
  return new JSDOM(await container.renderToString(page)).window.document
}

describe.each([
  {
    page: Terms,
    heading: 'Terms of service',
    version: apiSettings.Join.TermsVersion,
  },
  {
    page: PrivacyPolicy,
    heading: 'Privacy policy',
    version: apiSettings.Join.PrivacyPolicyVersion,
  },
])('the $heading page', ({ page, heading, version }) => {
  it('shows the version that the API asks users to accept', async () => {
    const document = await render(page)

    expect(document.querySelector('main')?.textContent).toContain(
      `Version ${version}`,
    )
  })

  it('is titled with its name and the product’s', async () => {
    const document = await render(page)

    expect(document.title).toBe(`${heading} · B2C Starter`)
  })

  it('has one top-level heading, naming it, in the main landmark', async () => {
    const document = await render(page)

    const headings = document.querySelectorAll('h1')
    expect(headings).toHaveLength(1)
    expect(headings[0]?.textContent).toBe(heading)
    expect(headings[0]?.closest('main')).not.toBeNull()
  })

  it('declares its language', async () => {
    const document = await render(page)

    expect(document.documentElement.lang).toBe('en')
  })
})
