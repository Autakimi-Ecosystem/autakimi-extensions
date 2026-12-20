import { BloggerSource } from '../../../../base/BloggerSource'

export class ComicVerse extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.comicverse',
      'Comic Verse',
      '0.0.2',
      'https://arcomixverse.blogspot.com',
      'ar',
      'ma.autakimi.extension.ar.comicverse',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'Comic Verse',
  pkg: 'ma.autakimi.extension.ar.comicverse',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Comic Verse',
      lang: 'ar',
      id: '7487319247633385575',
      baseUrl: 'https://arcomixverse.blogspot.com'
    }
  ]
}
