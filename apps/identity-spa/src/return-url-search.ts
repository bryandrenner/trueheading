// Zod's smaller API, since the whole of it would add about 15% to the JavaScript that
// each visitor downloads to sign in.
import * as z from 'zod/mini'

/**
 * The search params of a page that the identity host sends a browser to, with the request
 * to return to. Its name is ASP.NET Core's. Anything but text is left out, as if the URL
 * had none.
 */
export const returnUrlSearchSchema = z.object({
  ReturnUrl: z.catch(z.optional(z.string()), undefined),
})
