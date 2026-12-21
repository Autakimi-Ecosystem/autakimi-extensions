import { MadaraSource } from '../../../../base/MadaraSource'
import { Manga, MangaPage, Chapter, safeUrl } from '../../../../base/MadaraSource'
import * as cheerio from 'cheerio'

/**
 * Arena Scans adapter for https://arenascans.org/
 * Custom WordPress wp-manga theme using `a.acard` archive cards.
 */
export class ArenaScans extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.arenascans',
      'Arena Scans',
      '0.0.1',
      'https://arenascans.org',
      'en',
      'ma.autakimi.extension.en.arenascans',
      false
    )
  }

  getFeedTabs(): Array<{ id: string; label: string }> {
    return [
      { id: 'popular', label: 'Popular' },
      { id: 'trending', label: 'Trending' },
      { id: 'latest', label: 'Latest' },
      { id: 'new-manga', label: 'New' }
    ]
  }

  async fetchFeed(feedId: string, page: number): Promise<MangaPage> {
    if (feedId === 'popular' || feedId === 'views') return this.fetchPopular(page)
    if (feedId === 'trending') return this.fetchListByOrder('trending', page)
    if (feedId === 'latest') return this.fetchLatest(page)
    if (feedId === 'new-manga' || feedId === 'new') return this.fetchListByOrder('new-manga', page)
    return this.fetchPopular(page)
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    return this.fetchListByOrder('views', page)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    return this.fetchListByOrder('latest', page)
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    if (!query || !query.trim()) return this.fetchPopular(page)
    const q = encodeURIComponent(query.trim())
    const url =
      page === 1
        ? `${this.baseUrl}/?s=${q}&post_type=wp-manga`
        : `${this.baseUrl}/page/${page}/?s=${q}&post_type=wp-manga`
    return this.parseArenaList(url)
  }

  private async fetchListByOrder(orderby: string, page: number): Promise<MangaPage> {
    const url =
      page === 1
        ? `${this.baseUrl}/manga/?m_orderby=${orderby}`
        : `${this.baseUrl}/manga/page/${page}/?m_orderby=${orderby}`
    return this.parseArenaList(url)
  }

  private async parseArenaList(url: string): Promise<MangaPage> {
    const html = await this.fetchHtml(url, { silent: true })
    if (!html) return { manga: [], hasNextPage: false }

    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('a.acard, .agrid a[href*="/manga/"], .page-item-detail').each((_, el) => {
      const node = $(el)
      const link = node.is('a') ? node : node.find('a[href*="/manga/"]').first()
      let mangaUrl = (link.attr('href') || '').trim()
      if (!mangaUrl || mangaUrl.includes('/chapter-')) return
      mangaUrl = safeUrl(mangaUrl, this.baseUrl)
      if (!mangaUrl || mangaUrl === `${this.baseUrl}/manga/` || seen.has(mangaUrl)) return

      const title =
        (link.attr('title') || '').trim() ||
        node.find('.ac-title, .post-title a, h3, h4').first().text().trim() ||
        node.find('img').first().attr('alt')?.trim() ||
        ''
      if (!title || title.length < 2) return

      const img = node.find('img').first()
      let coverUrl = (
        img.attr('data-src') ||
        img.attr('data-lazy-src') ||
        img.attr('src') ||
        ''
      ).trim()
      coverUrl = safeUrl(coverUrl, this.baseUrl)
      // Strip WP thumbnail suffix if present for sharper covers
      if (coverUrl) {
        coverUrl = coverUrl.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)(?:\?.*)?$)/i, '')
      }

      const status =
        node.find('.ac-status, .mg_status, .status').first().text().replace(/\s+/g, ' ').trim() ||
        'Ongoing'

      seen.add(mangaUrl)
      manga.push({
        id: mangaUrl,
        title,
        coverUrl,
        url: mangaUrl,
        status,
        description: '',
        pkg: this.id
      })
    })

    const hasNextPage =
      $('.next.page-numbers, a.nextpostslink, a[rel="next"], .pagination .next').length > 0 ||
      manga.length >= 12
    return { manga, hasNextPage }
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const html = await this.fetchHtml(manga.url || '')
    if (!html) return manga
    const $ = cheerio.load(html)

    const title = $('h1').first().text().trim() || manga.title
    const rawCover =
      $('.summary_image img, .post-thumb img').first().attr('data-src') ||
      $('.summary_image img, .post-thumb img').first().attr('src') ||
      $('meta[property="og:image"]').attr('content') ||
      manga.coverUrl ||
      ''
    const coverUrl = safeUrl(rawCover, this.baseUrl)

    const description =
      $('.summary__content, .description-summary, .mk-synopsis, .entry-content p')
        .first()
        .text()
        .replace(/\s+/g, ' ')
        .trim() ||
      manga.description ||
      ''

    const genres: string[] = []
    $('.genres-content a, a[href*="/manga-genre/"]').each((_, el) => {
      const g = $(el).text().trim()
      if (g && !genres.includes(g)) genres.push(g)
    })

    const status =
      $('.post-status .summary-content, .ac-status').first().text().replace(/\s+/g, ' ').trim() ||
      manga.status ||
      'Ongoing'

    return {
      ...manga,
      title,
      coverUrl: coverUrl || manga.coverUrl,
      description,
      genres,
      status
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const cleanUrl = mangaUrl.endsWith('/') ? mangaUrl : `${mangaUrl}/`
    const ajaxUrl = `${cleanUrl}ajax/chapters/`
    let html = await this.fetchHtml(ajaxUrl, {
      method: 'POST',
      headers: {
        Referer: cleanUrl,
        'X-Requested-With': 'XMLHttpRequest'
      },
      silent: true
    })
    if (!html || !html.includes('chapter')) {
      html = await this.fetchHtml(cleanUrl)
    }
    if (!html) return []
    const $ = cheerio.load(html)
    const chapters: Chapter[] = []
    const seen = new Set<string>()

    let rows = $('.wp-manga-chapter a')
    if (rows.length === 0) rows = $('a[href*="/chapter"]')

    rows.each((i, el) => {
      const a = $(el)
      const href = (a.attr('href') || '').trim()
      if (!href || !href.includes('/chapter')) return
      const url = safeUrl(href, this.baseUrl)
      if (!url || seen.has(url)) return
      seen.add(url)

      const title = a.text().replace(/\s+/g, ' ').trim() || `Chapter ${i + 1}`
      const numMatch = url.match(/chapter-(\d+(?:-\d+)?)/i) || title.match(/(\d+(?:\.\d+)?)/)
      const num = numMatch ? parseFloat(numMatch[1].replace('-', '.')) : rows.length - i

      chapters.push({
        id: url,
        title,
        url,
        number: Number.isFinite(num) ? num : rows.length - i
      })
    })

    return chapters.sort((a, b) => b.number - a.number)
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const html = await this.fetchHtml(chapterUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const pages: string[] = []

    $('.reading-content img, img.wp-manga-chapter-img').each((_, el) => {
      const src = (
        $(el).attr('data-src') ||
        $(el).attr('data-lazy-src') ||
        $(el).attr('src') ||
        ''
      ).trim()
      if (src && src.startsWith('http')) {
        pages.push(src)
      }
    })

    return [...new Set(pages)]
  }
}

export const config = {
  name: 'Arena Scans',
  pkg: 'ma.autakimi.extension.en.arenascans',
  lang: 'en',
  version: '0.0.1',
  status: 'supported',
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Arena Scans',
      lang: 'en',
      id: 'ma.autakimi.extension.en.arenascans',
      baseUrl: 'https://arenascans.org'
    }
  ]
}
