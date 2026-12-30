import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage } from '../../../../types'
import * as cheerio from 'cheerio'

export class MangaLink extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalink',
      'Mangalink',
      '0.0.10',
      'https://link-manga.net',
      'ar',
      'ma.autakimi.extension.ar.mangalink',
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
        const manga = (this as any).parseMangaItems($).map((item: any) => ({
          ...item,
          coverUrl: item.coverUrl
            ? item.coverUrl.replace(/-\d+x\d+(?=\.(?:jpe?g|png|webp)(?:\?.*)?$)/i, '')
            : item.coverUrl
        }))
        if (manga.length > 0) return { manga, hasNextPage: manga.length >= 10 }
      }
    } catch {}

    // 2. Fallback: root HTML for page 1 only
    if (page === 1) {
      const res = await this.parseMangaList(this.baseUrl, { page: 1, silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    }

    return { manga: [], hasNextPage: false }
  }
}

export const config = {
  name: 'Mangalink',
  pkg: 'ma.autakimi.extension.ar.mangalink',
  lang: 'ar',
  version: '0.0.10',
  status: 'supported',
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'مانجا لينك',
      lang: 'ar',
      id: '3568795724496898351',
      baseUrl: 'https://link-manga.net'
    }
  ]
}
