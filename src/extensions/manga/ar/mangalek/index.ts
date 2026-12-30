import { MadaraSource } from '../../../../base/MadaraSource'
import { MangaPage, Manga, Chapter } from '../types'
import * as cheerio from 'cheerio'

export class MangaLek extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalek',
      'Manga Lek',
      '0.0.12',
      'https://mangaleknet.com', // Updated to latest working mirror
      'ar',
      'ma.autakimi.extension.ar.mangalek',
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
    if (feedId === 'trending') return this.fetchMangaListByOrder('trending', page)
    if (feedId === 'latest') return this.fetchLatest(page)
    if (feedId === 'new-manga' || feedId === 'new') {
      return this.fetchMangaListByOrder('new-manga', page)
    }
    return this.fetchPopular(page)
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    return this.fetchMangaListByOrder('views', page)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    return this.fetchMangaListByOrder('latest', page)
  }

  private async fetchMangaListByOrder(orderby: string, page: number): Promise<MangaPage> {
    // 1. Primary: Madara admin-ajax.php endpoint (bypasses Cloudflare 403 and supports infinite pagination)
    const ajaxRes = await this.fetchAjaxPagination(page, { m_orderby: orderby })
    if (ajaxRes.manga.length > 0) return ajaxRes

    // 2. Fallback: root HTML for page 1 only if AJAX is unavailable
    if (page === 1) {
      const rootRes = await this.parseMangaList(this.baseUrl, { page: 1, silent: true })
      if (rootRes.manga.length > 0) return { ...rootRes, hasNextPage: true }
    }

    return { manga: [], hasNextPage: false }
  }

  private async fetchAjaxPagination(
    page: number,
    params: Record<string, string>
  ): Promise<MangaPage> {
    const orderby = params.m_orderby || 'latest'
    const sortQuery =
      orderby === 'views'
        ? 'vars[orderby]=meta_value_num&vars[meta_key]=_wp_manga_views'
        : orderby === 'trending'
          ? 'vars[orderby]=meta_value_num&vars[meta_key]=_wp_manga_day_views_value'
          : orderby === 'new-manga' || orderby === 'new'
            ? 'vars[orderby]=date'
            : 'vars[orderby]=meta_value_num&vars[meta_key]=_latest_update'

    try {
      const body = `action=madara_load_more&page=${Math.max(0, page - 1)}&template=madara-core/content/content-archive&vars[post_type]=wp-manga&vars[posts_per_page]=20&vars[paged]=${page}&vars[order]=desc&${sortQuery}`
      const html = await this.fetchHtml(`${this.baseUrl}/wp-admin/admin-ajax.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: `${this.baseUrl}/`
        },
        body,
        silent: true
      })
      if (html) {
        const $ = cheerio.load(html)
        const manga = (this as any).parseMangaItems($).map((item: Manga) => ({
          ...item,
          coverUrl: item.coverUrl
            ? item.coverUrl.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)(?:\?.*)?$)/i, '')
            : item.coverUrl
        }))
        return { manga, hasNextPage: manga.length >= 10 }
      }
    } catch {}

    return { manga: [], hasNextPage: false }
  }

  private extractSlugFromUrl(url: string): string {
    const match = url.match(/\/manga\/([^/?#]+)/i)
    return match ? decodeURIComponent(match[1]) : ''
  }

  private async fetchAjaxBySlug(slug: string, template: string): Promise<string> {
    if (!slug) return ''
    try {
      const body = `action=madara_load_more&page=0&template=${encodeURIComponent(template)}&vars[post_type]=wp-manga&vars[name]=${encodeURIComponent(slug)}&vars[posts_per_page]=1`
      return (
        (await this.fetchHtml(`${this.baseUrl}/wp-admin/admin-ajax.php`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest',
            Referer: `${this.baseUrl}/`
          },
          body,
          silent: true
        })) || ''
      )
    } catch {
      return ''
    }
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    try {
      const details = await super.fetchMangaDetails(manga)
      if (details.description || (details.genres && details.genres.length > 0)) {
        return details
      }
    } catch (e: any) {
      console.log(`[MangaLek] fetchMangaDetails failed, trying Yoast/AJAX fallback: ${e.message}`)
    }

    const slug = this.extractSlugFromUrl(manga.url || '')
    const [yoastJson, searchHtml] = await Promise.all([
      this.fetchHtml(
        `${this.baseUrl}/wp-json/yoast/v1/get_head?url=${encodeURIComponent(manga.url || '')}`,
        { silent: true }
      ).catch(() => ''),
      this.fetchAjaxBySlug(slug, 'madara-core/content/content-search')
    ])

    let title = manga.title
    let description = manga.description || ''
    let status = manga.status
    let author = manga.author
    let artist = manga.artist
    const genres: string[] = Array.isArray(manga.genres) ? [...manga.genres] : []

    if (yoastJson) {
      try {
        const data = JSON.parse(yoastJson)
        const yoast = data.json || data
        const og = yoast.schema?.['@graph']?.find((x: any) => x['@type'] === 'WebPage')
        description = yoast.og_description || og?.description || data.og_description || description
        title = yoast.og_title || yoast.title || data.title || title
      } catch {}
    }

    if (searchHtml) {
      try {
        const $ = cheerio.load(searchHtml)
        const parsedTitle = $('.post-title h3 a').first().text().trim()
        if (parsedTitle) title = parsedTitle
        const parsedStatus = $('.mg_status .summary-content').first().text().trim()
        if (parsedStatus) status = parsedStatus
        const parsedAuthor = $('.mg_author .summary-content').first().text().trim()
        if (parsedAuthor) author = parsedAuthor
        const parsedArtist = $('.mg_artists .summary-content').first().text().trim()
        if (parsedArtist) artist = parsedArtist
        const parsedGenres: string[] = []
        $('.mg_genres .summary-content a').each((_, el) => {
          const g = $(el).text().trim()
          if (g) parsedGenres.push(g)
        })
        if (parsedGenres.length > 0) {
          genres.length = 0
          genres.push(...parsedGenres)
        }
      } catch {}
    }

    return {
      ...manga,
      title,
      description,
      status,
      author,
      artist,
      genres: [...new Set(genres)]
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    try {
      const chapters = await super.fetchChapters(mangaUrl)
      if (chapters.length > 0) return chapters
    } catch (e: any) {
      console.log(`[MangaLek] fetchChapters HTML failed, trying AJAX fallback: ${e.message}`)
    }

    const slug = this.extractSlugFromUrl(mangaUrl)
    const archiveHtml = await this.fetchAjaxBySlug(slug, 'madara-core/content/content-archive')
    if (archiveHtml) {
      const $ = cheerio.load(archiveHtml)
      const chapters: Chapter[] = []
      const seen = new Set<string>()
      $('.chapter-item .chapter a, .wp-manga-chapter a').each((i, el) => {
        const a = $(el)
        const url = (a.attr('href') || '').trim()
        const title = a.text().trim()
        if (!url || seen.has(url)) return
        seen.add(url)
        const numMatch = title.match(/\d+(?:\.\d+)?/)
        const date =
          a.closest('.chapter-item').find('.post-on a').attr('title')?.trim() ||
          a.closest('.chapter-item').find('.post-on').text().trim() ||
          undefined
        chapters.push({
          id: url,
          title: title || `Chapter ${i + 1}`,
          url,
          number: numMatch ? parseFloat(numMatch[0]) : i + 1,
          date
        })
      })
      if (chapters.length > 0) return chapters
    }

    return []
  }
}

export const config = {
  name: 'Mangalek',
  pkg: 'ma.autakimi.extension.ar.mangalek',
  lang: 'ar',
  version: '0.0.12',
  status: 'supported',
  nsfw: 0,
  sources: [
    {
      name: 'مانجا ليك',
      lang: 'ar',
      id: '918460697583900080',
      baseUrl: 'https://mangaleknet.com'
    }
  ],
  baseClass: 'Native'
}
