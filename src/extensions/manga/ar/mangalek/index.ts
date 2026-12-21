import { MadaraSource } from '../../../../base/MadaraSource'
import { MangaPage, Manga, Chapter } from '../types'
import * as cheerio from 'cheerio'

export class MangaLek extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalek',
      'Manga Lek',
      '0.0.6',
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
    const candidates =
      page === 1
        ? [
            `${this.baseUrl}/manga/?m_orderby=${orderby}`,
            `${this.baseUrl}/?m_orderby=${orderby}`,
            this.baseUrl
          ]
        : [
            `${this.baseUrl}/manga/page/${page}/?m_orderby=${orderby}`,
            `${this.baseUrl}/manga/?m_orderby=${orderby}&paged=${page}`,
            `${this.baseUrl}/page/${page}/?m_orderby=${orderby}`,
            `${this.baseUrl}/?m_orderby=${orderby}&paged=${page}`,
            `${this.baseUrl}/page/${page}/`,
            `${this.baseUrl}/?paged=${page}`,
            `${this.baseUrl}/?m_orderby=${orderby}&page=${page}`
          ]

    let lastStatusError: string | null = null
    for (const url of candidates) {
      try {
        const res = await this.parseMangaList(url, { page, silent: true })
        if (res.manga && res.manga.length > 0) {
          return { ...res, hasNextPage: true }
        }
      } catch (e: any) {
        lastStatusError = e?.message || String(e)
      }
    }

    if (page > 1) {
      const ajaxRes = await this.fetchAjaxPagination(page, { m_orderby: orderby })
      if (ajaxRes.manga.length > 0) return ajaxRes
    }

    // Surface real diagnostic instead of silently faking "END OF RESULTS" when blocked
    if (page > 1) {
      const probeHtml = await this.fetchHtml(candidates[0], { silent: false, throwOnError: true })
      if (probeHtml && probeHtml.toLowerCase().includes('just a moment')) {
        throw new Error(`HTTP 403 Forbidden / Cloudflare challenge triggered on ${candidates[0]}`)
      }
      if (lastStatusError) {
        throw new Error(lastStatusError)
      }
    }

    return { manga: [], hasNextPage: false }
  }

  private async fetchAjaxPagination(
    page: number,
    params: Record<string, string>
  ): Promise<MangaPage> {
    const orderby = params.m_orderby || 'latest'
    // 1. Standard WordPress root pagination (/page/2/?m_orderby=... and /page/2/)
    for (const url of [
      `${this.baseUrl}/page/${page}/?m_orderby=${orderby}`,
      `${this.baseUrl}/page/${page}/`,
      `${this.baseUrl}/?m_orderby=${orderby}&page=${page}`
    ]) {
      try {
        const res = await this.parseMangaList(url, { page, silent: true })
        if (res.manga && res.manga.length > 0) {
          return { ...res, hasNextPage: true }
        }
      } catch {}
    }

    // 2. Fallback to Madara load-more AJAX
    try {
      const body = `action=madara_load_more&page=${page}&template=html&vars[m_orderby]=${orderby}`
      const html = await this.fetchHtml(`${this.baseUrl}/wp-admin/admin-ajax.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Referer: this.baseUrl
        },
        body
      })
      if (html) {
        const $ = cheerio.load(html)
        const manga = (this as any).parseMangaItems($)
        return { manga, hasNextPage: manga.length > 0 }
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
  version: '0.0.6',
  status: 'partial',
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
