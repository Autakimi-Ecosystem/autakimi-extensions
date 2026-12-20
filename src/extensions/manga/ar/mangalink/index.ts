import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage } from '../../../../types'

export class MangaLink extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalink',
      'Mangalink',
      '0.0.5',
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
    const candidates =
      page === 1
        ? [
            `${this.baseUrl}/manga/?m_orderby=${orderby}`,
            `${this.baseUrl}/?m_orderby=${orderby}`,
            this.baseUrl
          ]
        : [
            `${this.baseUrl}/manga/page/${page}/?m_orderby=${orderby}`,
            `${this.baseUrl}/page/${page}/?m_orderby=${orderby}`,
            `${this.baseUrl}/page/${page}/`
          ]

    for (const url of candidates) {
      const res = await this.parseMangaList(url, { page, silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    }

    return orderby === 'latest' ? super.fetchLatest(page) : super.fetchPopular(page)
  }
}

export const config = {
  name: 'Mangalink',
  pkg: 'ma.autakimi.extension.ar.mangalink',
  lang: 'ar',
  version: '0.0.5',
  status: 'partial',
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
