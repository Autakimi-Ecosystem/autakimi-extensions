import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage, FetchOptions } from '../../../../types'

export class Manga3asq extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.manga3asq',
      '3asq',
      '0.0.2',
      'https://3asq.online',
      'ar',
      'ma.autakimi.extension.ar.manga3asq',
      false
    )
  }

  private filterExternal(res: MangaPage): MangaPage {
    const manga = (res.manga || []).filter((m) => (m.url || '').includes('3asq.online/manga/'))
    return { ...res, manga }
  }

  async fetchPopular(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    const url = `${this.baseUrl}/manga/page/${page}/?m_orderby=views`
    const res = await this.parseMangaList(url, { page, silent: true })
    if (res.manga.length > 0) return this.filterExternal(res)
    return this.filterExternal(
      await this.parseMangaList(`${this.baseUrl}/manga/?m_orderby=views`, { page })
    )
  }

  async fetchLatest(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    const url = `${this.baseUrl}/manga/page/${page}/?m_orderby=latest`
    const res = await this.parseMangaList(url, { page, silent: true })
    if (res.manga.length > 0) return this.filterExternal(res)
    return this.filterExternal(
      await this.parseMangaList(`${this.baseUrl}/manga/?m_orderby=latest`, { page })
    )
  }

  async searchManga(query: string, page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.filterExternal(await super.searchManga(query, page))
  }
}

export const config = {
  name: '3asq',
  pkg: 'ma.autakimi.extension.ar.manga3asq',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'مانجا العاشق',
      lang: 'ar',
      id: '1073624495230267708',
      baseUrl: 'https://3asq.online'
    }
  ]
}
