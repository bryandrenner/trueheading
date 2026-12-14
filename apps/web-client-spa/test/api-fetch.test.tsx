import { afterEach, describe, expect, it, vi } from 'vitest'
import { internalApi } from '../src/api/internal-api.ts'
import { publicApi } from '../src/api/public-api.ts'
import {
  ANTIFORGERY_TOKEN,
  calls,
  ITEM,
  me,
  requestsTo,
  stubApi,
} from './support/stub-api.ts'

const RENAME = 'PUT /api/internal/me/display-name'
const RESTORE = `POST /api/business-items/${ITEM.id}/restore`

// In a browser, which resolves the clients' relative URLs, as Node doesn't.
describe('the API clients', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // The token outlasts a test, so this file has only the one.
  it('share one antiforgery token', async () => {
    const fetch = stubApi({
      [RENAME]: () => me(),
      [RESTORE]: () => Response.json(ITEM),
    })

    await internalApi.PUT('/internal/me/display-name', {
      body: { displayName: 'Ada' },
    })
    await publicApi.POST('/business-items/{id}/restore', {
      params: { path: { id: ITEM.id }, header: { 'If-Match': '"3"' } },
    })

    expect(calls(fetch)).toEqual([
      'GET /bff/antiforgery-token',
      RENAME,
      RESTORE,
    ])
    for (const route of [RENAME, RESTORE]) {
      expect(requestsTo(fetch, route)[0]?.headers.get('X-XSRF-TOKEN')).toBe(
        ANTIFORGERY_TOKEN,
      )
    }
  })
})
