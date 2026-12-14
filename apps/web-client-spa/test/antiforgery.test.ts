import { describe, expect, it, vi } from 'vitest'
import {
  ANTIFORGERY_HEADER,
  ANTIFORGERY_TOKEN_PATH,
  withAntiforgery,
} from '../src/api/antiforgery.ts'

const API_URL = 'https://web-client.test/api/internal/join'

function token(value: string): Response {
  return Response.json({ requestToken: value })
}

function refusedToken(): Response {
  return Response.json(
    { status: 400, code: 'invalidAntiforgeryToken' },
    { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

function post(): Request {
  return new Request(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName: 'Ada' }),
  })
}

/** Stands in for the BFF: the token path answers with `tokens`, in turn, and the API with `api`. */
function stubBff(
  tokens: (() => Response)[],
  api: (request: Request) => Response | Promise<Response> = () =>
    new Response(null, { status: 204 }),
) {
  const tokenResponses = [...tokens]
  return vi.fn(async (input: string | Request) => {
    if (input === ANTIFORGERY_TOKEN_PATH) {
      const next = tokenResponses.shift()
      if (next === undefined) {
        throw new Error('The test gave no more tokens.')
      }
      return next()
    }
    return api(input as Request)
  })
}

describe('withAntiforgery', () => {
  it('sends a call that changes state with the token, in its header', async () => {
    const send = stubBff([() => token('first')])

    await withAntiforgery(send)(post())

    const sent = send.mock.calls[1]?.[0] as Request
    expect(sent.headers.get(ANTIFORGERY_HEADER)).toBe('first')
    expect(await sent.json()).toEqual({ displayName: 'Ada' })
  })

  it('sends a call that changes nothing without asking for a token', async () => {
    const send = stubBff([])

    await withAntiforgery(send)(new Request(API_URL))

    expect(send).toHaveBeenCalledOnce()
    const sent = send.mock.calls[0]?.[0] as Request
    expect(sent.headers.has(ANTIFORGERY_HEADER)).toBe(false)
  })

  it('asks for the token once, for every call', async () => {
    const send = stubBff([() => token('first')])
    const sendWithAntiforgery = withAntiforgery(send)

    await sendWithAntiforgery(post())
    await sendWithAntiforgery(post())

    expect(
      send.mock.calls.filter(([input]) => input === ANTIFORGERY_TOKEN_PATH),
    ).toHaveLength(1)
  })

  it('asks for a new token when the BFF refuses it, and sends the call again, once', async () => {
    const api = vi
      .fn<(request: Request) => Response>()
      .mockReturnValueOnce(refusedToken())
      .mockReturnValue(new Response(null, { status: 204 }))
    const send = stubBff([() => token('stale'), () => token('fresh')], api)

    const response = await withAntiforgery(send)(post())

    expect(response.status).toBe(204)
    const retried = api.mock.calls[1]?.[0]
    expect(retried?.headers.get(ANTIFORGERY_HEADER)).toBe('fresh')
    expect(await retried?.json()).toEqual({ displayName: 'Ada' })
  })

  it('gives back the second refusal, rather than trying forever', async () => {
    const api = vi.fn<(request: Request) => Response>(() => refusedToken())
    const send = stubBff([() => token('stale'), () => token('also stale')], api)

    const response = await withAntiforgery(send)(post())

    expect(response.status).toBe(400)
    expect(api).toHaveBeenCalledTimes(2)
  })

  it('gives back another bad request as it is', async () => {
    const api = vi.fn<(request: Request) => Response>(() =>
      Response.json(
        { status: 400, code: 'badRequest' },
        {
          status: 400,
          headers: { 'Content-Type': 'application/problem+json' },
        },
      ),
    )
    const send = stubBff([() => token('first')], api)

    const response = await withAntiforgery(send)(post())

    expect(response.status).toBe(400)
    expect(api).toHaveBeenCalledOnce()
  })

  it('fails the call when the BFF gives no token, and asks again next time', async () => {
    const send = stubBff([
      () => new Response(null, { status: 502 }),
      () => token('first'),
    ])
    const sendWithAntiforgery = withAntiforgery(send)

    await expect(sendWithAntiforgery(post())).rejects.toThrow('502')
    const response = await sendWithAntiforgery(post())

    expect(response.status).toBe(204)
  })
})
