import * as cheerio from 'cheerio'
import { AnimeSource } from './AnimeSource'
import type { Manga, MangaPage, Chapter, StreamingServer } from '../types'
import { safeUrl } from './urlUtils'

/**
 * Reusable adapter for WordPress AnimeStream (Themesia) sites.
 * Handles popular/latest/search, details, episodes (.eplister), and
 * base64-encoded <select class="mirror"> server extraction.
 */
export class AnimeStreamSource extends AnimeSource {
  constructor(
    id: string,
    name: string,
    version: string,
    baseUrl: string,
    lang: string,
    icon: string,
    nsfw: boolean = false
  ) {
    super(id, name, version, baseUrl, lang, icon, nsfw)
  }

  override getFeedLabels(): Record<string, string> {
    return {
      popular: 'Popular',
      latest: 'Latest Updates',
      search: 'Search'
    }
  }

  private async parseAnimeList(url: string): Promise<MangaPage> {
    const html = await this.fetchHtml(url)
    if (!html) return { manga: [], hasNextPage: false }

    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('.listupd .bs, .bsx').each((_, el) => {
      const node = $(el)
      const a = node.find('a').first()
      let href = (a.attr('href') || '').trim()
      if (!href || href === '#' || href.includes('/genres/') || href.includes('/tag/')) return
      href = safeUrl(href, this.baseUrl)
      if (!href || seen.has(href)) return
      seen.add(href)

      const img = node.find('img').first()
      const cover = safeUrl(
        (img.attr('data-src') || img.attr('data-lazy-src') || img.attr('src') || '').trim(),
        this.baseUrl
      )
      const title =
        node.find('.tt, h2, h3').first().clone().children().remove().end().text().trim() ||
        a.attr('title')?.trim() ||
        img.attr('alt')?.trim() ||
        'Untitled'
      const status = node.find('.status, .epx, .typez').first().text().trim() || 'Ongoing'

      manga.push({
        id: href,
        title,
        coverUrl: cover,
        url: href,
        status,
        mediaType: 'anime',
        pkg: this.id
      })
    })

    const hasNextPage =
      $('.hpage a.r, .pagination a.next, a[rel="next"]').length > 0 || manga.length >= 20
    return { manga, hasNextPage }
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    return this.parseAnimeList(`${this.baseUrl}/anime/?page=${page}&order=popular`)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    return this.parseAnimeList(`${this.baseUrl}/anime/?page=${page}&order=update`)
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    if (!query) return this.fetchPopular(page)
    return this.parseAnimeList(`${this.baseUrl}/page/${page}/?s=${encodeURIComponent(query)}`)
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const url = manga.url || manga.id
    if (!url) return manga
    const html = await this.fetchHtml(url)
    if (!html) return manga

    const $ = cheerio.load(html)
    const title = $('h1.entry-title').first().text().trim() || manga.title
    const description =
      $('.entry-content p, .desc, .mindesc').first().text().trim() || manga.description || ''
    const cover = safeUrl(
      $('.thumb img').first().attr('data-src') ||
        $('.thumb img').first().attr('src') ||
        $('meta[property="og:image"]').attr('content') ||
        manga.coverUrl ||
        '',
      this.baseUrl
    )
    const genres: string[] = []
    $('.genxed a, a[href*="/genres/"]').each((_, el) => {
      const g = $(el).text().trim()
      if (g && !genres.includes(g)) genres.push(g)
    })

    return {
      ...manga,
      title,
      description,
      coverUrl: cover || manga.coverUrl,
      genres: genres.length > 0 ? genres : manga.genres,
      mediaType: 'anime'
    }
  }

  async fetchChapters(animeUrl: string): Promise<Chapter[]> {
    const html = await this.fetchHtml(animeUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const chapters: Chapter[] = []
    const seen = new Set<string>()

    $('.eplister ul li a').each((i, el) => {
      const a = $(el)
      const href = safeUrl((a.attr('href') || '').trim(), this.baseUrl)
      if (!href || seen.has(href)) return
      seen.add(href)

      const numText = a.find('.epl-num').text().trim()
      const titleText = a.find('.epl-title').text().trim()
      const dateText = a.find('.epl-date').text().trim()
      const numMatch = (numText || a.text()).match(/\d+(?:\.\d+)?/)
      const num = numMatch ? parseFloat(numMatch[0]) : i + 1
      const title =
        numText && titleText
          ? `Episode ${numText} - ${titleText}`
          : numText
            ? `Episode ${numText}`
            : titleText || `Episode ${num}`

      chapters.push({
        id: href,
        title,
        url: href,
        number: num,
        date: dateText || undefined
      })
    })

    return chapters.sort((a, b) => b.number - a.number)
  }

  private decodeBase64(value: string): string {
    try {
      if (typeof atob === 'function') return atob(value)
      return Buffer.from(value, 'base64').toString('utf8')
    } catch {
      return ''
    }
  }

  async fetchPages(episodeUrl: string): Promise<StreamingServer[]> {
    const html = await this.fetchHtml(episodeUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const servers: StreamingServer[] = []
    const seen = new Set<string>()

    $('select.mirror option').each((_, el) => {
      const opt = $(el)
      const rawVal = (opt.attr('value') || '').trim()
      const label = opt.text().trim() || 'Server'
      if (!rawVal) return

      const decoded = this.decodeBase64(rawVal)
      const srcMatch = decoded.match(/src=["']([^"']+)["']/i)
      let embedUrl = srcMatch ? srcMatch[1].trim() : ''
      if (!embedUrl) return
      if (embedUrl.startsWith('//')) embedUrl = `https:${embedUrl}`
      if (seen.has(embedUrl)) return
      if (embedUrl.includes('a-ads.com') || embedUrl.includes('exoclick')) return
      seen.add(embedUrl)

      servers.push({
        name: label,
        url: embedUrl,
        quality: 'Auto',
        type: 'iframe',
        isDirect: false,
        headers: { Referer: episodeUrl }
      })
    })

    // Fallback: direct non-ad iframes on the episode page
    if (servers.length === 0) {
      $('iframe').each((i, el) => {
        let src = ($(el).attr('src') || $(el).attr('data-src') || '').trim()
        if (!src || src.includes('a-ads.com') || src.includes('facebook.com')) return
        if (src.startsWith('//')) src = `https:${src}`
        if (!src.startsWith('http') || seen.has(src)) return
        seen.add(src)
        servers.push({
          name: `Server ${i + 1}`,
          url: src,
          quality: 'Auto',
          type: 'iframe',
          isDirect: false,
          headers: { Referer: episodeUrl }
        })
      })
    }

    const enhancedServers: StreamingServer[] = await Promise.all(
      servers.map(async (s): Promise<StreamingServer> => {
        const direct = await this.resolveDirectStream(s.url)
        if (direct) {
          return {
            name: `${s.name} ⚡ Direct`,
            url: direct.url,
            quality: s.quality || 'Auto',
            type: direct.type as any,
            isDirect: true,
            headers: direct.headers || s.headers
          }
        }
        return s
      })
    )

    enhancedServers.sort((a, b) => {
      const aDirect = a.type === 'hls' || a.type === 'mp4' ? 1 : 0
      const bDirect = b.type === 'hls' || b.type === 'mp4' ? 1 : 0
      return bDirect - aDirect
    })

    return enhancedServers
  }
}
