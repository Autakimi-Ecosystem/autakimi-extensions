import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage } from '../../../../types'

export class MangaSpark extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangaspark',
      'MangaSpark',
      '0.0.3',
      'https://sparkmanga.net',
      'ar',
      'ma.autakimi.extension.ar.mangaspark',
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
  name: 'MangaSpark',
  pkg: 'ma.autakimi.extension.ar.mangaspark',
  lang: 'ar',
  version: '0.0.3',
  status: 'supported',
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'MangaSpark',
      lang: 'ar',
      id: '2436176998646301840',
      baseUrl: 'https://sparkmanga.net'
    }
  ]
}
