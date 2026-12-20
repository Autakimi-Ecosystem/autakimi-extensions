import * as cheerio from 'cheerio'
import type { ISourceAdapter, Manga, Chapter, MangaPage, FetchOptions } from '../../../../types'
import { safeUrl } from '../../../../base/urlUtils'

export class Onma implements ISourceAdapter {
  public id = 'ma.autakimi.extension.ar.onma'
  public name = 'Onma'
  public mediaType: 'manga' | 'anime' = 'manga'
  public version = '0.0.2'
  public theme = 'mangareader'
  public baseUrl = 'https://onma.me'
  public lang = 'ar'
  public icon = 'ma.autakimi.extension.ar.onma'
  public nsfw = false

  private ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

  private async fetchHtml(url: string, referer?: string): Promise<string> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': this.ua,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Referer: referer || `${this.baseUrl}/`
        }
      })
      if (!res.ok) return ''
      return await res.text()
    } catch {
      return ''
    }
  }

  private async parseList(url: string): Promise<MangaPage> {
    const html = await this.fetchHtml(url)
    if (!html) return { manga: [], hasNextPage: false }
    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('a[href*="/manga/"]').each((_, el) => {
      const a = $(el)
      const href = a.attr('href') || ''
      if (!href.match(/\/manga\/[^/]+$/)) return
      const fullUrl = safeUrl(href, this.baseUrl)
      if (!fullUrl || seen.has(fullUrl)) return

      const container = a.closest('.media, .thumbnail, .col-sm-6, .col-xs-6, .row, li')
      const img = a.find('img').first().length
        ? a.find('img').first()
        : container.find('img').first()
      const cover = safeUrl(img.attr('data-src') || img.attr('src') || '', this.baseUrl)
      const title =
        a.attr('title')?.trim() ||
        a.find('h4, h3, h5, .media-heading, strong').text().trim() ||
        img.attr('alt')?.trim() ||
        container.find('h4, h3, h5, .media-heading').first().text().trim() ||
        a.text().trim()
      if (!title || title.length < 2) return

      seen.add(fullUrl)
      manga.push({
        id: fullUrl,
        title,
        coverUrl: cover,
        url: fullUrl,
        status: 'Ongoing',
        pkg: this.id
      })
    })

    const hasNextPage =
      $('a[rel="next"], .pagination .next a, ul.pagination li.active + li a').length > 0
    return { manga, hasNextPage }
  }

  async fetchPopular(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.parseList(`${this.baseUrl}/filterList?page=${page}&sortBy=views&asc=false`)
  }

  async fetchLatest(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.parseList(`${this.baseUrl}/manga-list?page=${page}`)
  }

  async searchManga(query: string, page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    const res = await this.parseList(
      `${this.baseUrl}/filterList?page=${page}&cat=&alpha=&sortBy=name&asc=true&author=&artist=&tag=&name=${encodeURIComponent(query)}`
    )
    if (res.manga.length > 0) return res
    // Fallback to quick search JSON endpoint
    try {
      const r = await fetch(`${this.baseUrl}/search?query=${encodeURIComponent(query)}`, {
        headers: {
          'User-Agent': this.ua,
          'X-Requested-With': 'XMLHttpRequest',
          Referer: `${this.baseUrl}/`
        }
      })
      if (r.ok) {
        const json: any = await r.json()
        const suggestions: any[] = json?.suggestions || []
        const manga: Manga[] = suggestions.map((s) => ({
          id: `${this.baseUrl}/manga/${s.data}`,
          title: s.value,
          coverUrl: `${this.baseUrl}/uploads/manga/${s.data}/cover/cover_250x350.jpg`,
          url: `${this.baseUrl}/manga/${s.data}`,
          status: 'Ongoing',
          pkg: this.id
        }))
        return { manga, hasNextPage: false }
      }
    } catch {}
    return res
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const html = await this.fetchHtml(manga.url || manga.id)
    if (!html) return manga
    const $ = cheerio.load(html)
    const title = $('h3.panel-title, .widget-title, h1').first().text().trim() || manga.title
    const description =
      $('.well p, .manga-description, .summary').first().text().trim() || manga.description
    const cover = safeUrl(
      $('.boxed img, .img-responsive').first().attr('src') || manga.coverUrl || '',
      this.baseUrl
    )
    const genres: string[] = []
    $('a[href*="/category/"]').each((_, el) => {
      const g = $(el).text().trim()
      if (g && !genres.includes(g)) genres.push(g)
    })
    return {
      ...manga,
      title,
      description,
      coverUrl: cover || manga.coverUrl,
      genres: genres.length > 0 ? genres : manga.genres
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const html = await this.fetchHtml(mangaUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const slug = mangaUrl.split('/').filter(Boolean).pop() || ''
    const chapters: Chapter[] = []
    const seen = new Set<string>()

    $(`a[href*="/manga/${slug}/"]`).each((i, el) => {
      const a = $(el)
      const href = a.attr('href') || ''
      if (!href || href.replace(/\/$/, '') === mangaUrl.replace(/\/$/, '')) return
      const fullUrl = safeUrl(href, this.baseUrl)
      if (!fullUrl || seen.has(fullUrl)) return
      seen.add(fullUrl)
      const chTitle = a.text().replace(/\s+/g, ' ').trim() || `Chapter ${i + 1}`
      const numMatch = chTitle.match(/\d+(?:\.\d+)?/) || fullUrl.match(/\/(\d+(?:\.\d+)?)\/?$/)
      const number = numMatch ? parseFloat(numMatch[1] || numMatch[0]) : i + 1
      chapters.push({
        id: fullUrl,
        title: chTitle,
        url: fullUrl,
        number
      })
    })

    return chapters.sort((a, b) => b.number - a.number)
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const html = await this.fetchHtml(chapterUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const pages: string[] = []
    const seen = new Set<string>()

    $('#all img, .scan-page, .viewer-cnt img').each((_, el) => {
      const raw = $(el).attr('data-src') || $(el).attr('src') || ''
      const src = safeUrl(raw.trim(), this.baseUrl)
      if (!src || seen.has(src) || src.startsWith('data:')) return
      seen.add(src)
      pages.push(src)
    })

    return pages
  }
}

export const config = {
  name: 'Onma',
  pkg: 'ma.autakimi.extension.ar.onma',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'مانجا اون لاين',
      lang: 'ar',
      id: '3326207764385094270',
      baseUrl: 'https://onma.me'
    }
  ]
}
