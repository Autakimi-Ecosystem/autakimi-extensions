import { BloggerSource } from '../../../../base/BloggerSource'

export class XSanoManga extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.xsanomanga',
      'XSano Manga',
      '0.0.2',
      'https://www.xsano-manga.com',
      'ar',
      'ma.autakimi.extension.ar.xsanomanga',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'XSano Manga',
  pkg: 'ma.autakimi.extension.ar.xsanomanga',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'XSano Manga',
      lang: 'ar',
      id: '6170348197605244575',
      baseUrl: 'https://www.xsano-manga.com'
    }
  ]
}
