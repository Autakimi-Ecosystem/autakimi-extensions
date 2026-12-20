import { AnimeStreamSource } from '../../../../base/AnimeStreamSource'

export class AnimeXinSource extends AnimeStreamSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.animexin',
      'AnimeXin',
      '0.0.1',
      'https://animexin.dev',
      'en',
      'ma.autakimi.extension.en.animexin',
      false
    )
  }
}

export const config = {
  name: 'AnimeXin',
  pkg: 'ma.autakimi.extension.en.animexin',
  lang: 'en',
  version: '0.0.1',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  mediaType: 'anime',
  baseClass: 'Native',
  sources: [
    {
      name: 'AnimeXin',
      lang: 'en',
      id: '8901234567890123403',
      baseUrl: 'https://animexin.dev'
    }
  ]
}
