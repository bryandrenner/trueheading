import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  lastListSearch,
  rememberListSearch,
} from '../src/business-items/last-business-item-list-search.ts'

const KEY = 'businessItems.listSearch'

// Stands in for the tab's `sessionStorage`, which Node doesn't have.
function stubSessionStorage(storage: Partial<Storage>) {
  vi.stubGlobal('window', { sessionStorage: storage })
}

function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    clear: () => {
      items.clear()
    },
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => {
      items.delete(key)
    },
    setItem: (key, value) => {
      items.set(key, value)
    },
  }
}

describe('the list’s last search', () => {
  let storage: Storage

  beforeEach(() => {
    storage = memoryStorage()
    stubSessionStorage(storage)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is none until the list is shown', () => {
    expect(lastListSearch()).toEqual({})
  })

  it('is the sort and the filters that the list last had', () => {
    rememberListSearch({ sort: '-name', tier: 'A' })
    rememberListSearch({
      sort: '-start,name',
      tier: 'B',
      draft: true,
      startFrom: '2026-01-01',
      startTo: '2026-01-31',
    })

    expect(lastListSearch()).toEqual({
      sort: '-start,name',
      tier: 'B',
      draft: true,
      startFrom: '2026-01-01',
      startTo: '2026-01-31',
    })
  })

  it('leaves out what’s no longer valid, as the URL’s search does', () => {
    storage.setItem(KEY, JSON.stringify({ sort: 'colour', tier: 'A' }))

    expect(lastListSearch()).toEqual({ tier: 'A' })
  })

  it.each(['not JSON', '[]', 'null', '"text"'])(
    'is none when what’s kept is %s',
    (stored) => {
      storage.setItem(KEY, stored)

      expect(lastListSearch()).toEqual({})
    },
  )

  it('is none, and keeps nothing, when the browser refuses storage', () => {
    const refuse = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
    stubSessionStorage({ getItem: refuse, setItem: refuse })

    expect(() => {
      rememberListSearch({ tier: 'A' })
    }).not.toThrow()
    expect(lastListSearch()).toEqual({})
  })
})
