import { describe, expect, it } from 'vitest'

// The deployed public website, such as `https://b2cstarter.drenner.tech`.
const deployedUrl = process.env['DEPLOYED_URL']

describe('deployed homepage', () => {
  it('is served', async () => {
    if (!deployedUrl) {
      throw new Error(
        "Set DEPLOYED_URL to the deployed public website, such as https://b2cstarter.drenner.tech. Or run: nx smoke-test public-website, which sets it to the deploy environment's.",
      )
    }

    const response = await fetch(deployedUrl)

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toMatch(/^text\/html/)
    expect(await response.text()).toContain('<h1>B2C Starter</h1>')
  })
})
