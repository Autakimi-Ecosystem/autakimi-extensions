import { BloggerSource } from '../../../../base/BloggerSource'

export class LonerTranslations extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.lonertranslations',
      'Loner Translations',
      '0.0.2',
      'https://loner-tl.blogspot.com',
      'ar',
      'ma.autakimi.extension.ar.lonertranslations',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'Loner Translations',
  pkg: 'ma.autakimi.extension.ar.lonertranslations',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Loner Translations',
      lang: 'ar',
      id: '323105186892383931',
      baseUrl: 'https://loner-tl.blogspot.com'
    }
  ]
}
