import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage } from '../../../../types'

export class MangaStarz extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangastarz',
      'Manga Starz',
      '0.0.5',
      'https://starzmanga.org',
      'ar',
      'ma.autakimi.extension.ar.mangastarz',
      false
    )
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    if (page === 1) {
      const res = await this.parseMangaList(this.baseUrl, { silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    }
    return super.fetchPopular(page)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    if (page === 1) {
      const res = await this.parseMangaList(this.baseUrl, { silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    }
    return super.fetchLatest(page)
  }
}

export const config = {
  name: 'Manga Starz',
  pkg: 'ma.autakimi.extension.ar.mangastarz',
  lang: 'ar',
  version: '0.0.5',
  status: 'supported',
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Manga Starz',
      lang: 'ar',
      id: '6058166507489091982',
      baseUrl: 'https://starzmanga.org'
    }
  ]
}
