import { MadaraSource } from '../../../../base/MadaraSource'
import type { MangaPage } from '../../../../types'

export class MangaLink extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangalink',
      'Mangalink',
      '0.0.4',
      'https://link-manga.net',
      'ar',
      'ma.autakimi.extension.ar.mangalink',
      false
    )
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    if (page === 1) {
      const sorted = await this.parseMangaList(`${this.baseUrl}/?m_orderby=views`, { silent: true })
      if (sorted.manga.length > 0) return { ...sorted, hasNextPage: true }
      const res = await this.parseMangaList(this.baseUrl, { silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    } else {
      for (const url of [
        `${this.baseUrl}/page/${page}/?m_orderby=views`,
        `${this.baseUrl}/page/${page}/`
      ]) {
        const res = await this.parseMangaList(url, { page, silent: true })
        if (res.manga.length > 0) return { ...res, hasNextPage: true }
      }
    }
    return super.fetchPopular(page)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    if (page === 1) {
      const sorted = await this.parseMangaList(`${this.baseUrl}/?m_orderby=latest`, {
        silent: true
      })
      if (sorted.manga.length > 0) return { ...sorted, hasNextPage: true }
      const res = await this.parseMangaList(this.baseUrl, { silent: true })
      if (res.manga.length > 0) return { ...res, hasNextPage: true }
    } else {
      for (const url of [
        `${this.baseUrl}/page/${page}/?m_orderby=latest`,
        `${this.baseUrl}/page/${page}/`
      ]) {
        const res = await this.parseMangaList(url, { page, silent: true })
        if (res.manga.length > 0) return { ...res, hasNextPage: true }
      }
    }
    return super.fetchLatest(page)
  }
}

export const config = {
  name: 'Mangalink',
  pkg: 'ma.autakimi.extension.ar.mangalink',
  lang: 'ar',
  version: '0.0.4',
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
