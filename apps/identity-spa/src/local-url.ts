/**
 * Whether a URL stays on the identity host, as ASP.NET Core's `IsLocalUrl` decides, so
 * that a page that leaves for a URL from its query can't send a browser to another site.
 */
export function isLocalUrl(url: string): boolean {
  return (
    url.startsWith('/') &&
    (url.length === 1 || (url[1] !== '/' && url[1] !== '\\')) &&
    !hasControlCharacter(url)
  )
}

// As .NET's `char.IsControl` finds, such as a line break, which could split a header.
function hasControlCharacter(url: string): boolean {
  for (let index = 0; index < url.length; index++) {
    const code = url.charCodeAt(index)
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true
    }
  }
  return false
}
