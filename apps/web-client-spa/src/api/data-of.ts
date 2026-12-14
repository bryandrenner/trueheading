/**
 * What the API answered a query's call with, such as an `internalApi.GET`. It throws for
 * any other answer, since that's how TanStack Query learns that a query failed. A write
 * uses `attempt` instead, which keeps the refusal as a value.
 */
export async function dataOf<T>(
  call: Promise<{ data?: T; response: Response }>,
): Promise<T> {
  const { data, response } = await call
  if (data === undefined) {
    throw new Error(`The API answered ${String(response.status)}.`)
  }
  return data
}
