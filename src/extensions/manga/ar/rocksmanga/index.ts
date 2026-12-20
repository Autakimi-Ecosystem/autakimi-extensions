import * as cheerio from 'cheerio'
import type { ISourceAdapter, Manga, Chapter, MangaPage, FetchOptions } from '../../../../types'
import { safeUrl } from '../../../../base/urlUtils'

export class RocksManga implements ISourceAdapter {
  public id = 'ma.autakimi.extension.ar.rocksmanga'
  public name = 'Rocks Manga'
  public mediaType: 'manga' | 'anime' = 'manga'
  public version = '0.0.2'
  public theme = 'custom-ssr'
  public baseUrl = 'https://rocksmanga.com'
  public lang = 'ar'
  public icon = 'ma.autakimi.extension.ar.rocksmanga'
  public nsfw = false

  private ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

  private async fetchHtml(url: string): Promise<string> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': this.ua,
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

  private async parseList(url: string): Promise<MangaPage> {
    const html = await this.fetchHtml(url)
    if (!html) return { manga: [], hasNextPage: false }
    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('a[href^="/manga/"]').each((_, el) => {
      const a = $(el)
      const href = a.attr('href') || ''
      if (!href.match(/^\/manga\/[^/]+$/)) return
      const fullUrl = safeUrl(href, this.baseUrl)
      if (!fullUrl || seen.has(fullUrl)) return

      const img = a.find('img').first()
      const cover = safeUrl(img.attr('src') || img.attr('data-src') || '', this.baseUrl)
      const title =
        a.find('h2, h3, h4, .title').first().text().trim() ||
        img.attr('alt')?.trim() ||
        a.attr('title')?.trim() ||
        a.text().replace(/\s+/g, ' ').trim()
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

    const hasNextPage = manga.length >= 12
    return { manga, hasNextPage }
  }

  async fetchPopular(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.parseList(`${this.baseUrl}/manga?page=${page}&sort=views`)
  }

  async fetchLatest(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.parseList(`${this.baseUrl}/manga?page=${page}&sort=latest`)
  }

  async searchManga(query: string, page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.parseList(`${this.baseUrl}/manga?page=${page}&search=${encodeURIComponent(query)}`)
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const html = await this.fetchHtml(manga.url || manga.id)
    if (!html) return manga
    const $ = cheerio.load(html)
    const title = $('h1').first().text().trim() || manga.title
    const description =
      $('meta[name="description"]').attr('content')?.trim() ||
      $('p').first().text().trim() ||
      manga.description
    const cover =
      safeUrl($('meta[property="og:image"]').attr('content') || '', this.baseUrl) || manga.coverUrl
    return {
      ...manga,
      title,
      description,
      coverUrl: cover
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const html = await this.fetchHtml(mangaUrl)
    if (!html) return []
    const $ = cheerio.load(html)
    const chapters: Chapter[] = []
    const seen = new Set<string>()

    $('a[href*="/chapter/"]').each((i, el) => {
      const a = $(el)
      const href = a.attr('href') || ''
      const fullUrl = safeUrl(href, this.baseUrl)
      if (!fullUrl || seen.has(fullUrl)) return
      seen.add(fullUrl)
      const numMatch = fullUrl.match(/\/chapter\/(\d+(?:\.\d+)?)/)
      const number = numMatch ? parseFloat(numMatch[1]) : i + 1
      const title = a.text().replace(/\s+/g, ' ').trim() || `الفصل ${number}`
      chapters.push({
        id: fullUrl,
        title,
        url: fullUrl,
        number
      })
    })

    return chapters.sort((a, b) => b.number - a.number)
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const html = await this.fetchHtml(chapterUrl)
    if (!html) return []
    const matches =
      html.match(
        /https:\/\/(?:cdn\.rocksmanga\.com\/chapters|[^"'\s\\<>]*rockscans\.org\/wp-content\/uploads)\/[^"'\s\\<>]+\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s\\<>]*)?/gi
      ) || []
    const pages: string[] = []
    const seen = new Set<string>()
    for (const raw of matches) {
      const cleaned = raw.replace(/\\u0026/g, '&')
      const base = cleaned.split('?')[0]
      if (seen.has(base)) continue
      seen.add(base)
      pages.push(cleaned)
    }
    return pages.sort((a, b) => {
      const na = parseInt(a.match(/\/(\d+)\.\w+/)?.[1] || '0', 10)
      const nb = parseInt(b.match(/\/(\d+)\.\w+/)?.[1] || '0', 10)
      return na - nb
    })
  }
}

export const config = {
  name: 'Rocks Manga',
  pkg: 'ma.autakimi.extension.ar.rocksmanga',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'روكس مانجا',
      lang: 'ar',
      id: '3324505543652797517',
      baseUrl: 'https://rocksmanga.com'
    }
  ]
}
