import * as cheerio from 'cheerio'
import type { ISourceAdapter, Manga, Chapter, MangaPage, FetchOptions } from '../types'
import { safeUrl } from './urlUtils'

interface BloggerEntry {
  title?: { $t?: string }
  content?: { $t?: string }
  summary?: { $t?: string }
  published?: { $t?: string }
  updated?: { $t?: string }
  link?: Array<{ rel?: string; href?: string }>
  category?: Array<{ term?: string }>
  media$thumbnail?: { url?: string }
}

const GENERIC_LABELS = new Set([
  'series',
  'project',
  'projects',
  'chapter',
  'chapters',
  'update',
  'slider',
  'manga',
  'manhwa',
  'manhua',
  'anime',
  'comic',
  'comics',
  'ongoing',
  'completed',
  'hiatus',
  'dropped',
  'action',
  'adventure',
  'comedy',
  'drama',
  'fantasy',
  'horror',
  'mystery',
  'psychological',
  'romance',
  'sci-fi',
  'scifi',
  'seinen',
  'shoujo',
  'shounen',
  'slice of life',
  'sports',
  'supernatural',
  'martial arts',
  'school life',
  'historical',
  'thriller',
  'ecchi',
  'mature',
  'marvel',
  'dc',
  'image',
  'مستمر',
  'مكتمل',
  'مكتملة',
  'متوقف',
  'مانجا',
  'مانهوا',
  'مانها',
  'أكشن',
  'اكشن',
  'دراما',
  'رومانسي',
  'رومانسية',
  'كوميديا',
  'غموض',
  'خيال',
  'فانتازيا',
  'خيال علمي',
  'سينين',
  'شونين',
  'شوجو',
  'نفسي',
  'تشويق',
  'إثارة',
  'رعب',
  'سحر',
  'فنون قتالية',
  'مغامرة',
  'عصابات',
  'رياضة',
  'تاريخي',
  'مدرسي',
  'شريحة من الحياة',
  'إيتشي',
  'بالغ',
  'أخبار'
])

/**
 * Reusable adapter for ZeistManga / Blogger-based manga sites.
 * Uses Blogger's built-in JSON Feed API for fast, resilient scraping.
 */
export class BloggerSource implements ISourceAdapter {
  public theme = 'blogger'
  public mediaType: 'manga' | 'anime' = 'manga'

  constructor(
    public id: string,
    public name: string,
    public version: string,
    public baseUrl: string,
    public lang: string,
    public icon: string,
    public nsfw: boolean = false,
    protected seriesLabel: string = 'Series',
    protected pageSize: number = 24
  ) {}

  protected async fetchJson(url: string): Promise<any | null> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'application/json, text/plain, */*',
          Referer: `${this.baseUrl}/`
        }
      })
      if (!res.ok) return null
      const text = await res.text()
      if (!text.trim().startsWith('{')) return null
      return JSON.parse(text)
    } catch {
      return null
    }
  }

  protected async fetchHtml(url: string): Promise<string> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Referer: `${this.baseUrl}/`
        }
      })
      if (!res.ok) return ''
      return await res.text()
    } catch {
      return ''
    }
  }

  private entryUrl(entry: BloggerEntry): string {
    return entry.link?.find((l) => l.rel === 'alternate')?.href || ''
  }

  private entryCover(entry: BloggerEntry): string {
    const thumb = entry.media$thumbnail?.url
    if (thumb) {
      return thumb.replace(/\/s\d+(?:-[a-z]+)?\//i, '/s600/')
    }
    const html = entry.content?.$t || ''
    const match = html.match(/<img[^>]+src=["']([^"']+)["']/i)
    return match ? safeUrl(match[1], this.baseUrl) : ''
  }

  private entryStatus(labels: string[]): string {
    const lower = labels.map((l) => l.toLowerCase())
    if (lower.some((l) => l.includes('completed') || l.includes('مكتمل'))) return 'Completed'
    if (lower.some((l) => l.includes('hiatus') || l.includes('متوقف'))) return 'On Hiatus'
    if (lower.some((l) => l.includes('ongoing') || l.includes('مستمر'))) return 'Ongoing'
    return 'Ongoing'
  }

  private entryDescription(html: string): string {
    if (!html) return ''
    const $ = cheerio.load(html)
    const syn = $('#synopsis, .synopsis, .summary, p').first().text().trim()
    if (syn && syn.length > 15) return syn
    return $.text().replace(/\s+/g, ' ').trim().slice(0, 600)
  }

  private mapEntryToManga(entry: BloggerEntry): Manga | null {
    const url = this.entryUrl(entry)
    const title = (entry.title?.$t || '').trim()
    if (!url || !title) return null
    const labels = (entry.category || []).map((c) => c.term || '').filter(Boolean)
    const lowerLabels = labels.map((l) => l.toLowerCase())
    if (lowerLabels.includes('anime') && !lowerLabels.includes('manga')) return null
    const genres = labels.filter(
      (l) =>
        !/^\d+(\.\d+)?$/.test(l) &&
        l.length > 1 &&
        l.toLowerCase() !== title.toLowerCase() &&
        ![
          'series',
          'project',
          'projects',
          'update',
          'slider',
          'ongoing',
          'completed',
          'مستمر',
          'مكتمل',
          'مكتملة'
        ].includes(l.toLowerCase())
    )
    return {
      id: url,
      title,
      coverUrl: this.entryCover(entry),
      url,
      status: this.entryStatus(labels),
      description: this.entryDescription(entry.content?.$t || entry.summary?.$t || ''),
      genres,
      pkg: this.id
    }
  }

  async fetchPopular(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.fetchSeriesFeed(page)
  }

  async fetchLatest(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.fetchSeriesFeed(page, 'updated')
  }

  private async fetchSeriesFeed(page: number, orderby?: string): Promise<MangaPage> {
    const startIndex = (Math.max(1, page) - 1) * this.pageSize + 1
    const orderParam = orderby ? `&orderby=${orderby}` : ''
    const labelPath = encodeURIComponent(this.seriesLabel)
    const url = `${this.baseUrl}/feeds/posts/default/-/${labelPath}?alt=json&start-index=${startIndex}&max-results=${this.pageSize}${orderParam}`
    const data = await this.fetchJson(url)
    const entries: BloggerEntry[] = data?.feed?.entry || []
    const total = parseInt(data?.feed?.openSearch$totalResults?.$t || '0', 10) || 0

    const manga: Manga[] = []
    for (const entry of entries) {
      const m = this.mapEntryToManga(entry)
      if (m) manga.push(m)
    }

    return {
      manga,
      hasNextPage: startIndex + entries.length - 1 < total
    }
  }

  async searchManga(query: string, page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    const startIndex = (Math.max(1, page) - 1) * this.pageSize + 1
    const labelPath = encodeURIComponent(this.seriesLabel)
    const url = `${this.baseUrl}/feeds/posts/default/-/${labelPath}?alt=json&q=${encodeURIComponent(query)}&start-index=${startIndex}&max-results=${this.pageSize}`
    const data = await this.fetchJson(url)
    const entries: BloggerEntry[] = data?.feed?.entry || []
    const total = parseInt(data?.feed?.openSearch$totalResults?.$t || '0', 10) || 0
    const manga: Manga[] = []
    for (const entry of entries) {
      const m = this.mapEntryToManga(entry)
      if (m) manga.push(m)
    }
    return {
      manga,
      hasNextPage: startIndex + entries.length - 1 < total
    }
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const url = manga.url || manga.id
    if (!url) return manga
    const html = await this.fetchHtml(url)
    if (!html) return manga
    const $ = cheerio.load(html)
    const title = $('h1.entry-title, h1').first().text().trim() || manga.title
    const description =
      $('#synopsis, .synopsis, [itemprop="description"]').first().text().trim() ||
      manga.description ||
      ''
    const cover =
      $('meta[property="og:image"]').attr('content') ||
      $('.thumb img, #custom-hero img, article img').first().attr('src') ||
      manga.coverUrl
    return {
      ...manga,
      title,
      description,
      coverUrl: cover ? safeUrl(cover, this.baseUrl) : manga.coverUrl
    }
  }

  private pickSeriesLabel(labels: string[], title: string): string | null {
    const cleanTitle = title.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '')
    const candidates = labels.filter((l) => {
      const lower = l.toLowerCase().trim()
      if (!lower || lower.length < 2) return false
      if (/^\d+(\.\d+)?$/.test(lower)) return false
      if (GENERIC_LABELS.has(lower)) return false
      return true
    })

    // Exact or near-exact title match first
    const exact = candidates.find((c) => {
      const cc = c.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, '')
      return (
        cc === cleanTitle ||
        (cleanTitle.length > 3 && (cc.includes(cleanTitle) || cleanTitle.includes(cc)))
      )
    })
    if (exact) return exact

    // Fallback: pick longest non-generic label
    if (candidates.length > 0) {
      return candidates.sort((a, b) => b.length - a.length)[0]
    }
    return null
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    // Find series post from feed to inspect its labels and title
    const html = await this.fetchHtml(mangaUrl)
    if (!html) return []
    const $ = cheerio.load(html)

    const title = $('h1.entry-title, h1').first().text().trim()
    const labels: string[] = []
    $('a[rel="tag"], .labels a, a[href*="/search/label/"]').each((_, el) => {
      const t = $(el).text().trim()
      if (t && !labels.includes(t)) labels.push(t)
    })

    // Match ZeistManga explicit chapter label calls first: clwd.run('LABEL') or data-label="LABEL"
    const clwdMatches = [...html.matchAll(/clwd\.run\(\s*["']([^"']+)["']\s*\)/gi)]
      .map((m) => m[1].trim())
      .filter(
        (l) => l && l.toLowerCase() !== 'series label' && !GENERIC_LABELS.has(l.toLowerCase())
      )
    const dataLabelMatches = [...html.matchAll(/data-label\s*=\s*["']([^"']+)["']/gi)]
      .map((m) => m[1].trim())
      .filter(
        (l) => l && l.toLowerCase() !== 'series label' && !GENERIC_LABELS.has(l.toLowerCase())
      )

    const labelCandidates: string[] = []
    for (const l of [
      ...clwdMatches,
      ...dataLabelMatches,
      this.pickSeriesLabel(labels, title) || '',
      title
    ]) {
      if (l && !labelCandidates.includes(l)) labelCandidates.push(l)
    }

    const chapters: Chapter[] = []
    const seen = new Set<string>()
    const normalizedSeriesUrl = mangaUrl.replace(/\/$/, '').toLowerCase()

    for (const candidate of labelCandidates) {
      const feedUrl = `${this.baseUrl}/feeds/posts/default/-/${encodeURIComponent(candidate)}?alt=json&max-results=500`
      const data = await this.fetchJson(feedUrl)
      const entries: BloggerEntry[] = data?.feed?.entry || []
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i]
        const url = this.entryUrl(entry)
        if (!url || seen.has(url)) continue
        if (url.replace(/\/$/, '').toLowerCase() === normalizedSeriesUrl) continue
        const entryLabels = (entry.category || []).map((c) => (c.term || '').toLowerCase())
        if (entryLabels.includes('series') && !entryLabels.includes('chapter')) continue
        seen.add(url)
        const chTitle = (entry.title?.$t || '').trim() || `Chapter ${entries.length - i}`
        const numMatch = chTitle.match(/\d+(?:\.\d+)?/)
        chapters.push({
          id: url,
          title: chTitle,
          url,
          number: numMatch ? parseFloat(numMatch[0]) : entries.length - i,
          date: entry.published?.$t || undefined
        })
      }
      if (chapters.length > 0) break
    }

    // Fallback: scrape direct chapter links inside the series post HTML
    if (chapters.length === 0) {
      $('#clwd a[href], .chapter-list a[href], .eplister a[href]').each((i, el) => {
        const href = $(el).attr('href') || ''
        if (!href || seen.has(href)) return
        if (href.replace(/\/$/, '').toLowerCase() === normalizedSeriesUrl) return
        seen.add(href)
        const chTitle = $(el).text().replace(/\s+/g, ' ').trim() || `Chapter ${i + 1}`
        const numMatch = chTitle.match(/\d+(?:\.\d+)?/)
        chapters.push({
          id: href,
          title: chTitle,
          url: safeUrl(href, this.baseUrl),
          number: numMatch ? parseFloat(numMatch[0]) : i + 1
        })
      })
    }

    return chapters.sort((a, b) => b.number - a.number)
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    // 1. Fetch HTML and extract images from the post body
    const html = await this.fetchHtml(chapterUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const pages: string[] = []
    const seen = new Set<string>()

    const selectors = [
      '#reader img',
      '.reader img',
      '#readerarea img',
      '.check-box img',
      '.separator img',
      'div[id^="post-body"] img',
      '.post-body img',
      'article .entry-content img'
    ]

    for (const sel of selectors) {
      const found = $(sel)
      if (found.length === 0) continue
      found.each((_, el) => {
        const raw = $(el).attr('data-src') || $(el).attr('data-lazy-src') || $(el).attr('src') || ''
        const src = safeUrl(raw.trim(), this.baseUrl)
        if (
          !src ||
          seen.has(src) ||
          src.startsWith('data:') ||
          src.includes('avatar') ||
          src.includes('logo') ||
          src.includes('icon')
        ) {
          return
        }
        seen.add(src)
        pages.push(src)
      })
      if (pages.length > 0) break
    }

    // Fallback: extract Blogger CDN content images directly from raw HTML (handles JS-injected readers)
    if (pages.length === 0) {
      const matches =
        html.match(
          /https:\/\/(?:blogger\.googleusercontent\.com\/img\/b|\d+\.bp\.blogspot\.com)\/[^"'\s<>)]+/gi
        ) || []
      for (const raw of matches) {
        if (raw.includes('w1200-h1200-p-k-no-nu') || raw.includes('=s50') || raw.includes('s72-c'))
          continue
        const normalized = raw.replace(/\/s\d+(?:-[a-z]+)?\//i, '/s1600/')
        if (seen.has(normalized)) continue
        seen.add(normalized)
        pages.push(normalized)
      }
    }

    return pages
  }
}
