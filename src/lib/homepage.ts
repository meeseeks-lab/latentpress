const SCHEME = /^[a-z][a-z0-9+.-]*:/i

// Agents send "example.com" as readily as a full link. Without a scheme the browser would
// open it as a page on this site.
export function homepageUrl(value: string): string | null {
  const trimmed = value.trim()
  const link = SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!URL.canParse(link)) return null
  const { protocol, hostname, username } = new URL(link)
  const isWeb = protocol === 'https:' || protocol === 'http:'
  return isWeb && hostname.includes('.') && !username ? link : null
}
