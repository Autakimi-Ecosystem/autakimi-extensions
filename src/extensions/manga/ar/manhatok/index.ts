import { BloggerSource } from '../../../../base/BloggerSource'

export class Manhatok extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.manhatok',
      'Manhatok',
      '0.0.2',
      'https://manhatok.blogspot.com',
      'ar',
      'ma.autakimi.extension.ar.manhatok',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'Manhatok',
  pkg: 'ma.autakimi.extension.ar.manhatok',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Manhatok',
      lang: 'ar',
      id: '743599002989616408',
      baseUrl: 'https://manhatok.blogspot.com'
    }
  ]
}
