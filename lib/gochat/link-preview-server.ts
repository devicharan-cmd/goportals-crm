import 'server-only'
import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'

function publicAddress(address: string) {
  if (isIP(address) !== 4) return false
  const [a,b,c] = address.split('.').map(Number)
  return a !== 0 && a !== 10 && a !== 127 && a < 224 &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || b === 0 || b === 2)) &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 198 && (b === 18 || b === 19 || b === 51)) &&
    !(a === 203 && b === 0 && c === 113)
}

async function fetchPublic(input: string, image: boolean | 'json', redirects = 0): Promise<{ body: Buffer; type: string; url: string }> {
  const url = new URL(input)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    (url.port && url.port !== (url.protocol === 'https:' ? '443' : '80')) || redirects > 3) throw new Error('Invalid URL')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const addresses = await lookup(host, { all: true, family: 4 })
  if (!addresses.length || addresses.some(item => !publicAddress(item.address))) throw new Error('Private address')
  const address = addresses[0].address
  const result = await new Promise<{ body: Buffer; type: string; redirect?: string }>((resolve, reject) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      headers: { 'User-Agent': 'GoChat-LinkPreview/1.0', Accept: image === 'json' ? 'application/json' : image ? 'image/*' : 'text/html' },
      lookup: (_host, _options, callback) => callback(null, address, 4),
    }, response => {
      const status = response.statusCode ?? 0
      if (status >= 300 && status < 400 && response.headers.location) {
        response.resume()
        resolve({ body: Buffer.alloc(0), type: '', redirect: new URL(response.headers.location, url).href })
        return
      }
      const type = String(response.headers['content-type'] ?? '').split(';')[0].toLowerCase()
      if (status !== 200 || (image === 'json' ? type !== 'application/json' :
        image ? !['image/jpeg','image/png','image/webp','image/gif'].includes(type) : type !== 'text/html')) {
        response.destroy(); reject(new Error('Unsupported response')); return
      }
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > (image === true ? 750000 : 300000)) { response.destroy(); reject(new Error('Response too large')) }
        else chunks.push(chunk)
      })
      response.on('end', () => resolve({ body: Buffer.concat(chunks), type }))
      response.on('error', reject)
    })
    request.setTimeout(5000, () => request.destroy(new Error('Timeout')))
    request.on('error', reject)
    request.end()
  })
  return result.redirect ? fetchPublic(result.redirect, image, redirects + 1) : { ...result, url: url.href }
}

function decode(value: string) {
  return value.replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&#(\d+);/g, (_, n: string) => {
      const code = Number(n)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }).replace(/\s+/g, ' ').trim()
}

export async function getGoChatPreview(input: string) {
  const original = new URL(input)
  const host = original.hostname.toLowerCase()
  if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(host) &&
    (original.pathname === '/watch' || original.pathname.startsWith('/shorts/') || host === 'youtu.be')) {
    try {
      const endpoint = new URL('https://www.youtube.com/oembed')
      endpoint.searchParams.set('url', original.href)
      endpoint.searchParams.set('format', 'json')
      const response = await fetchPublic(endpoint.href, 'json')
      const data = JSON.parse(response.body.toString('utf8')) as { title?: string; author_name?: string; thumbnail_url?: string }
      let image: string | undefined
      if (data.thumbnail_url) {
        try {
          const asset = await fetchPublic(data.thumbnail_url, true)
          image = 'data:' + asset.type + ';base64,' + asset.body.toString('base64')
        } catch { /* Show the text preview when the thumbnail is unavailable. */ }
      }
      if (data.title) return { title: data.title.slice(0, 200), description: (data.author_name ?? '').slice(0, 300), domain: host, image }
    } catch { /* Fall back to the page metadata. */ }
  }
  const page = await fetchPublic(input, false)
  const html = page.body.toString('utf8')
  const meta = new Map<string,string>()
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = new Map<string,string>()
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attrs.set(match[1].toLowerCase(), decode(match[2] ?? match[3] ?? match[4]))
    }
    const key = attrs.get('property') ?? attrs.get('name')
    if (key && attrs.has('content')) meta.set(key.toLowerCase(), attrs.get('content')!)
  }
  const title = (meta.get('og:title') || meta.get('twitter:title') || decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')).slice(0,200)
  const description = (meta.get('og:description') || meta.get('description') || meta.get('twitter:description') || '').slice(0,300)
  let image: string | undefined
  const imageUrl = meta.get('og:image') || meta.get('twitter:image')
  if (imageUrl) {
    try {
      const asset = await fetchPublic(new URL(imageUrl, page.url).href, true)
      image = 'data:' + asset.type + ';base64,' + asset.body.toString('base64')
    } catch { /* A missing image should not prevent a text preview. */ }
  }
  return { title: title || new URL(page.url).hostname, description, domain: new URL(page.url).hostname, image }
}
