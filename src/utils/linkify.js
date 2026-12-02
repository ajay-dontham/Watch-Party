const LINK = /https?:\/\/[^\s<>"']+/gi
// Punctuation that ends a sentence rather than a link: "see https://example.com/page."
const TRAILING = /[.,!?;:]+$/

function trimLink(candidate) {
  let link = candidate.replace(TRAILING, '')
  // "(https://example.com)": the bracket closes the sentence's, unless the link opened one itself
  while (link.endsWith(')') && !link.includes('(')) {
    link = link.slice(0, -1).replace(TRAILING, '')
  }
  return link
}

function isWebAddress(candidate) {
  try {
    const { protocol, hostname } = new URL(candidate)
    return (protocol === 'http:' || protocol === 'https:') && hostname.length > 0
  } catch {
    return false
  }
}

/**
 * Splits text into plain parts and web links: [{ text }, { text, href }, ...].
 * Only http and https addresses become links; everything else stays text exactly as written.
 */
export function splitLinks(text) {
  const parts = []
  let position = 0

  for (const match of text.matchAll(LINK)) {
    const link = trimLink(match[0])
    if (!isWebAddress(link)) {
      continue
    }
    if (match.index > position) {
      parts.push({ text: text.slice(position, match.index) })
    }
    parts.push({ text: link, href: link })
    position = match.index + link.length
  }
  if (position < text.length) {
    parts.push({ text: text.slice(position) })
  }
  return parts
}
