import { BloggerSource } from '../../../../base/BloggerSource'

export class MangaAiLand extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.mangaailand',
      'Manga Ai Land',
      '0.0.2',
      'https://manga-ai-land.blogspot.com',
      'ar',
      'ma.autakimi.extension.ar.mangaailand',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'Manga Ai Land',
  pkg: 'ma.autakimi.extension.ar.mangaailand',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Manga Ai Land',
      lang: 'ar',
      id: '7109397520501699498',
      baseUrl: 'https://manga-ai-land.blogspot.com'
    }
  ]
}
