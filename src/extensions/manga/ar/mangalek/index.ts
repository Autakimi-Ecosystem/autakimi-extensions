import { MadaraSource } from '../../../../base/MadaraSource'
import { MangaPage, Manga, Chapter } from '../types'
import * as cheerio from 'cheerio'

export class MangaLek extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalek',
      'Manga Lek',
      '0.0.10',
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

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    try {
      return await super.fetchMangaDetails(manga)
    } catch (e: any) {
      console.log(`[MangaLek] fetchMangaDetails failed, trying Yoast API fallback: ${e.message}`)
      const yoastUrl = `${this.baseUrl}/wp-json/yoast/v1/get_head?url=${encodeURIComponent(manga.url || '')}`
      const jsonStr = await this.fetchHtml(yoastUrl, { silent: true })
      if (jsonStr) {
        try {
          const data = JSON.parse(jsonStr)
          const og = data.json_ld?.['@graph']?.find((x: any) => x['@type'] === 'WebPage')
          return {
            ...manga,
            description: data.og_description || og?.description || manga.description,
            title: data.title || manga.title
          }
        } catch (err) {}
      }
      return manga
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    try {
      const chapters = await super.fetchChapters(mangaUrl)
      if (chapters.length > 0) return chapters
      throw new Error('No chapters found in HTML')
    } catch (e: any) {
      console.log(`[MangaLek] fetchChapters failed, trying extended ID recovery: ${e.message}`)
      const html = await this.fetchHtml(mangaUrl, { silent: true })
      const idMatch =
        html.match(/manga-id-(\d+)/) ||
        html.match(/id="manga-id" value="(\d+)"/) ||
        html.match(/"post_id":"?(\d+)"?/)

      if (idMatch && idMatch[1]) {
        const mangaId = idMatch[1]
        const ajaxUrl = `${this.baseUrl}/wp-admin/admin-ajax.php`
        const body = `action=manga_get_chapters&manga=${mangaId}`

        try {
          const ajaxRes = await this.fetchHtml(ajaxUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body
          })

          if (ajaxRes && ajaxRes.length > 50) {
            const $ = cheerio.load(ajaxRes)
            const rows = $('.wp-manga-chapter a')
            const chapters: Chapter[] = []
            rows.each((i, el) => {
              const a = $(el)
              const url = a.attr('href') || ''
              const title = a.text().trim()
              if (url) chapters.push({ id: url, title, url, number: rows.length - i })
            })
            if (chapters.length > 0) return chapters
          }
        } catch (err) {}
      }
      return []
    }
  }
}

export const config = {
  name: 'Mangalek',
  pkg: 'ma.autakimi.extension.ar.mangalek',
  lang: 'ar',
  version: '0.0.10',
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
