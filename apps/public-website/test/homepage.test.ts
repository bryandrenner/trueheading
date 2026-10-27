import { experimental_AstroContainer as AstroContainer } from 'astro/container'
import { JSDOM } from 'jsdom'
import { beforeAll, describe, expect, it } from 'vitest'
import Homepage from '../src/pages/index.astro'

describe('homepage', () => {
  let document: Document

  beforeAll(async () => {
    const container = await AstroContainer.create()
    const html = await container.renderToString(Homepage)
    document = new JSDOM(html).window.document
  })

  it('declares its language', () => {
    expect(document.documentElement.lang).toBe('en')
  })

  it('is titled with the product name', () => {
    expect(document.title).toBe('B2C Starter Repository')
  })

  it('has one main landmark', () => {
    expect(document.querySelectorAll('main')).toHaveLength(1)
  })

  it('has one top-level heading, naming the product, in the main landmark', () => {
    const headings = document.querySelectorAll('h1')

    expect(headings).toHaveLength(1)
    expect(headings[0]?.textContent).toBe('B2C Starter Repository')
    expect(headings[0]?.closest('main')).not.toBeNull()
  })
})
