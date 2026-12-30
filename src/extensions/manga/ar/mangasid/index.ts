import { MadaraSource } from '../../../../base/MadaraSource'
import { MangaPage, Manga, Chapter } from '../types'
import * as cheerio from 'cheerio'

const READER_PROOF_SALT = '3fcb2d0dbc04d18f18096494ed1163104d7d6f825f116f52'

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]

function utf8Bytes(input: string): number[] {
  const bytes: number[] = []
  for (let i = 0; i < input.length; i++) {
    let code = input.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00)
        i++
      }
    }
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      )
    }
  }
  return bytes
}

function rotr(value: number, bits: number): number {
  return ((value >>> bits) | (value << (32 - bits))) >>> 0
}

function sha256Hex(input: string): string {
  const bytes = utf8Bytes(input)
  const bitLength = bytes.length * 8
  const bitLengthHi = Math.floor(bitLength / 0x100000000)
  const bitLengthLo = bitLength >>> 0

  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  bytes.push(
    (bitLengthHi >>> 24) & 0xff,
    (bitLengthHi >>> 16) & 0xff,
    (bitLengthHi >>> 8) & 0xff,
    bitLengthHi & 0xff,
    (bitLengthLo >>> 24) & 0xff,
    (bitLengthLo >>> 16) & 0xff,
    (bitLengthLo >>> 8) & 0xff,
    bitLengthLo & 0xff
  )

  let h0 = 0x6a09e667
  let h1 = 0xbb67ae85
  let h2 = 0x3c6ef372
  let h3 = 0xa54ff53a
  let h4 = 0x510e527f
  let h5 = 0x9b05688c
  let h6 = 0x1f83d9ab
  let h7 = 0x5be0cd19

  const w = new Array<number>(64)
  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = h0
    let b = h1
    let c = h2
    let d = h3
    let e = h4
    let f = h5
    let g = h6
    let h = h7

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    h0 = (h0 + a) >>> 0
    h1 = (h1 + b) >>> 0
    h2 = (h2 + c) >>> 0
    h3 = (h3 + d) >>> 0
    h4 = (h4 + e) >>> 0
    h5 = (h5 + f) >>> 0
    h6 = (h6 + g) >>> 0
    h7 = (h7 + h) >>> 0
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7].map((part) => part.toString(16).padStart(8, '0')).join('')
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#34;/g, '"')
    .replace(/&#x22;/gi, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
}

function unwrapAstroPayload(value: any): any {
  if (Array.isArray(value)) return value.map(unwrapAstroValue)
  if (value && typeof value === 'object') {
    const result: Record<string, any> = {}
    for (const key of Object.keys(value)) {
      result[key] = unwrapAstroValue(value[key])
    }
    return result
  }
  return value
}

function unwrapAstroValue(value: any): any {
  if (Array.isArray(value)) {
    if (value.length === 2 && typeof value[0] === 'number' && value[0] >= 0 && value[0] <= 3) {
      const type = value[0]
      const payload = value[1]
      if (type === 1) {
        return Array.isArray(payload) ? payload.map(unwrapAstroValue) : unwrapAstroPayload(payload)
      }
      return unwrapAstroPayload(payload)
    }
    return value.map(unwrapAstroValue)
  }
  return unwrapAstroPayload(value)
}

function extractChapterViewerProps(html: string): Record<string, any> | null {
  const candidates: Array<{ component: string; props: string }> = []
  const tagRegex = /<astro-island\b[^>]*>/gi
  let tagMatch: RegExpExecArray | null
  while ((tagMatch = tagRegex.exec(html)) !== null) {
    const tag = tagMatch[0]
    const propsMatch = tag.match(/\bprops=["']([^"']*)["']/i)
    if (!propsMatch) continue
    const componentMatch = tag.match(/\bcomponent-url=["']([^"']*)["']/i)
    candidates.push({
      component: componentMatch ? componentMatch[1] : '',
      props: decodeHtmlEntities(propsMatch[1])
    })
  }

  const ordered = [
    ...candidates.filter((c) => c.component.includes('ChapterImageViewer')),
    ...candidates.filter((c) => !c.component.includes('ChapterImageViewer'))
  ]

  for (const candidate of ordered) {
    if (
      !candidate.component.includes('ChapterImageViewer') &&
      !candidate.props.includes('imageUrls') &&
      !candidate.props.includes('unlockToken')
    ) {
      continue
    }
    try {
      const parsed = JSON.parse(candidate.props)
      if (!parsed || typeof parsed !== 'object') continue
      const result: Record<string, any> = {}
      for (const key of Object.keys(parsed)) {
        result[key] = unwrapAstroValue(parsed[key])
      }
      return result
    } catch {}
  }

  return null
}

function collectPageUrls(entries: any[]): string[] {
  const urls: string[] = []
  for (const entry of entries) {
    const candidate =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
          ? entry.url || entry.src || ''
          : ''
    if (typeof candidate === 'string' && candidate.trim()) {
      urls.push(candidate.trim())
    }
  }
  return urls
}

function hasPendingImageEntries(entries: any[]): boolean {
  return entries.some((entry) => {
    if (!entry) return true
    if (typeof entry === 'string') return !entry.trim()
    if (typeof entry === 'object') return Boolean(entry.pending) || !entry.url
    return true
  })
}

export class MangaSid extends MadaraSource {
  private apiUrl = 'https://api.mangasid.com/api'

  constructor() {
    super(
      'ma.autakimi.extension.ar.mangasid',
      'MangaSid',
      '0.0.6',
      'https://mangasid.com',
      'ar',
      'ma.autakimi.extension.ar.mangasid',
      false
    )
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    const url = `${this.apiUrl}/manga?sort=views&limit=20&page=${page}`
    return this.parseApiMangaList(url)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    const url = `${this.apiUrl}/manga?sort=latest&limit=20&page=${page}`
    return this.parseApiMangaList(url)
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    const url = `${this.apiUrl}/manga?search=${encodeURIComponent(query)}&limit=20&page=${page}`
    return this.parseApiMangaList(url)
  }

  private async parseApiMangaList(url: string): Promise<MangaPage> {
    const jsonStr = await this.fetchHtml(url, { silent: true })
    if (!jsonStr) return { manga: [], hasNextPage: false }

    try {
      const data = JSON.parse(jsonStr)
      // The API returns { success: true, data: { mangas: [...] } }
      const items =
        data.data?.mangas ||
        (Array.isArray(data.data) ? data.data : Array.isArray(data) ? data : [])

      const manga: Manga[] = items.map((item: any) => {
        let coverUrl = item.cover_image || ''
        if (coverUrl.includes('api.mangatek.com')) {
          coverUrl = coverUrl.replace('api.mangatek.com', 'api.mangasid.com')
        }

        return {
          id: String(item.id),
          title: item.title,
          coverUrl,
          url: `${this.baseUrl}/manga/${item.slug}`,
          status: item.status || 'Unknown',
          description:
            item.description || item.description_preview || item.content || item.excerpt || ''
        }
      })

      return {
        manga,
        hasNextPage: items.length >= 20
      }
    } catch (e: any) {
      console.error('[MangaSid] Failed to parse API response:', e.message)
      return { manga: [], hasNextPage: false }
    }
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const url = `${this.apiUrl}/manga/${manga.id}`
    const jsonStr = await this.fetchHtml(url, { silent: true })
    if (!jsonStr) return manga

    try {
      const data = JSON.parse(jsonStr)
      const details = data.data || data

      const genres: string[] = []
      if (details.display_tags) {
        details.display_tags.forEach((tag: any) => genres.push(tag.name || tag))
      }

      return {
        ...manga,
        title: details.title || manga.title,
        description: details.description || details.description_preview || '',
        author: details.author || 'Unknown',
        status: details.status || 'Ongoing',
        genres: [...new Set(genres)]
      }
    } catch (e) {
      console.error('[MangaSid] Failed to fetch details from API:', e)
      return manga
    }
  }

  async fetchChapters(mangaIdOrUrl: string): Promise<Chapter[]> {
    let mangaId = mangaIdOrUrl

    // If it's a full URL, try to extract ID or fetch HTML to find it
    if (mangaIdOrUrl.startsWith('http')) {
      // 1. Try to extract numeric ID from URL slug if it follows a pattern like /manga/123-slug (unlikely for MangaSid)
      // 2. Fallback: Fetch HTML and look for the ID
      const html = await this.fetchHtml(mangaIdOrUrl)
      if (!html) return []

      const unescapedHtml = html.replace(/&quot;/g, '"')

      const idMatch =
        unescapedHtml.match(/"id"\s*:\s*\[\d+,\s*(\d+)\]/) || // Astro state pattern
        unescapedHtml.match(/"id"\s*:\s*(\d+)/) ||
        unescapedHtml.match(/id\s*=\s*(\d+)/) ||
        unescapedHtml.match(/"manga_?id"\s*:\s*(\d+)/)

      mangaId = idMatch ? idMatch[1] : ''

      if (!mangaId) {
        console.warn('[MangaSid] Could not find numeric ID from HTML, falling back to basic scrap.')
        return this.scrapeChaptersFromHtml(html)
      }
    }

    // Now we have a numeric ID (hopefully), fetch from API
    const apiUrl = `${this.apiUrl}/manga/${mangaId}`
    const jsonStr = await this.fetchHtml(apiUrl, { silent: true })
    if (!jsonStr) return []

    try {
      const data = JSON.parse(jsonStr)
      const details = data.data || data
      const slug = details.slug || mangaId
      const apiChapters = details.MangaChapters || details.chapters || []

      return apiChapters
        .map((ch: any) => ({
          id: `${this.baseUrl}/reader/${slug}/${ch.chapter_number}`,
          title: `الفصل ${ch.chapter_number}${ch.title ? ` - ${ch.title}` : ''}`,
          url: `${this.baseUrl}/reader/${slug}/${ch.chapter_number}`,
          number: parseFloat(ch.chapter_number),
          date: ch.release_date || undefined
        }))
        .sort((a: any, b: any) => b.number - a.number)
    } catch (e: any) {
      console.error('[MangaSid] Failed to fetch chapters from API:', e.message)
      return []
    }
  }

  private scrapeChaptersFromHtml(html: string): Chapter[] {
    const $ = cheerio.load(html)
    const chapters: Chapter[] = []

    // Specific selector to avoid "Start Reading" button
    $('div.grid a[href*="/reader/"]').each((_, el) => {
      const a = $(el)
      const url = a.attr('href')
      if (!url) return

      const absoluteUrl = url.startsWith('http') ? url : new URL(url, this.baseUrl).toString()
      const title = a.find('h3').text().trim() || a.text().trim()

      // Filter out empty or "Start Reading" style links
      if (!title || title.includes('ابدأ')) return

      const numMatch = title.match(/\d+/)
      const number = numMatch ? parseFloat(numMatch[0]) : 0

      chapters.push({
        id: absoluteUrl,
        title,
        url: absoluteUrl,
        number
      })
    })

    return chapters.sort((a, b) => b.number - a.number)
  }

  private async fetchUnlockedPages(info: {
    chapterId: number | string
    unlockToken: string
    mangaSlug: string
    chapterNumber: string
    gateMode: string
  }): Promise<string[]> {
    try {
      const proof = sha256Hex(`${READER_PROOF_SALT}|${info.unlockToken}|${info.chapterId}`)
      const payload: Record<string, any> = {
        chapterId: info.chapterId,
        mangaSlug: info.mangaSlug,
        chapterNumber: info.chapterNumber,
        token: info.unlockToken,
        proof
      }
      if (info.gateMode === 'shadow') payload.shadow = 1

      const res = await fetch(`${this.apiUrl}/reader/pages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Referer: `${this.baseUrl}/`
        },
        body: JSON.stringify(payload)
      } as any)

      if (!res.ok) return []
      const raw = await res.text()
      if (!raw) return []

      const data = JSON.parse(raw)
      if (!data?.success || !Array.isArray(data.data)) return []
      return collectPageUrls(data.data)
    } catch (e: any) {
      console.warn('[MangaSid] Failed to unlock reader pages:', e?.message || String(e))
      return []
    }
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const html = await this.fetchHtml(chapterUrl)
    if (!html) return []

    // New Astro reader: ChapterImageViewer island props carry chapter metadata
    // and (when gateMode is on) only the first two pages; unlock the rest via API.
    const props = extractChapterViewerProps(html)
    if (props) {
      const rawImages = Array.isArray(props.imageUrls) ? props.imageUrls : []
      const imageUrls = collectPageUrls(rawImages)
      const gateMode = typeof props.gateMode === 'string' ? props.gateMode : 'off'
      const gated = gateMode === 'on' || gateMode === 'shadow'
      const hasPending = rawImages.length > 0 && hasPendingImageEntries(rawImages)
      const chapterId =
        typeof props.chapterId === 'number' || typeof props.chapterId === 'string'
          ? props.chapterId
          : ''
      const unlockToken = typeof props.unlockToken === 'string' ? props.unlockToken : ''

      if ((gated || hasPending || imageUrls.length === 0) && chapterId !== '' && unlockToken) {
        const pathMatch = chapterUrl.match(/\/reader\/([^/?#]+)\/([^/?#]+)/)
        const mangaSlug = String(
          props.mangaSlug || (pathMatch ? decodeURIComponent(pathMatch[1]) : '')
        )
        const chapterNumber = String(
          props.chapterNumber ??
            props.chapterRef ??
            (pathMatch ? decodeURIComponent(pathMatch[2]) : '')
        )

        if (mangaSlug && chapterNumber) {
          const unlockedUrls = await this.fetchUnlockedPages({
            chapterId,
            unlockToken,
            mangaSlug,
            chapterNumber,
            gateMode
          })
          if (unlockedUrls.length > 0) return unlockedUrls
        }
      }

      if (imageUrls.length > 0) return imageUrls
    }

    // Legacy extraction from script tags (Astro hydration state)
    const tokenMatch = html.match(/"chapter_token"\s*:\s*"([^"]+)"/)
    const imagesMatch = html.match(/"images"\s*:\s*(\[[^\]]+\])/)

    if (tokenMatch && imagesMatch) {
      try {
        const token = tokenMatch[1]
        const imageIds = JSON.parse(imagesMatch[1])
        return imageIds.map(
          (id: string) => `${this.apiUrl}/chapters/stream/${token}/${id}?v=${Date.now()}`
        )
      } catch (err: any) {
        console.warn('[MangaSid] Failed to extract JSON images:', err.message)
      }
    }

    // Fallback: search ONLY inside the reader page containers (.manga-page img),
    // excluding comment avatars, profile decorations, site logos, and covers.
    const $ = cheerio.load(html)
    const pages: string[] = []
    const isExcludedAsset = (url: string) => {
      const lower = url.toLowerCase()
      return (
        lower.includes('/avatars/') ||
        lower.includes('/decorations/') ||
        lower.includes('/logo/') ||
        lower.includes('/covers/')
      )
    }

    $('.manga-page img').each((_, el) => {
      const src = ($(el).attr('src') || $(el).attr('data-src') || '').trim()
      if (src && !isExcludedAsset(src)) {
        pages.push(src)
      }
    })

    if (pages.length === 0) {
      $('img').each((_, el) => {
        const src = ($(el).attr('src') || $(el).attr('data-src') || '').trim()
        if (
          src &&
          !isExcludedAsset(src) &&
          (src.includes('/stream/') ||
            src.includes('/public-mangatek/') ||
            src.includes('img.mangasid.com'))
        ) {
          pages.push(src)
        }
      })
    }

    return [...new Set(pages)]
  }
}

export const config = {
  name: 'MangaSid',
  pkg: 'ma.autakimi.extension.ar.mangasid',
  lang: 'ar',
  version: '0.0.6',
  status: 'supported',
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'مانجا سيد',
      lang: 'ar',
      id: '7657007209499352345',
      baseUrl: 'https://mangasid.com'
    }
  ]
}
