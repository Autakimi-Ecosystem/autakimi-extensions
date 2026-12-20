import { AnimeStreamSource } from '../../../../base/AnimeStreamSource'

export class AnimeKhorSource extends AnimeStreamSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.animekhor',
      'AnimeKhor',
      '0.0.1',
      'https://animekhor.org',
      'en',
      'ma.autakimi.extension.en.animekhor',
      false
    )
  }
}

export const config = {
  name: 'AnimeKhor',
  pkg: 'ma.autakimi.extension.en.animekhor',
  lang: 'en',
  version: '0.0.1',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  mediaType: 'anime',
  baseClass: 'Native',
  sources: [
    {
      name: 'AnimeKhor',
      lang: 'en',
      id: '8901234567890123401',
      baseUrl: 'https://animekhor.org'
    }
  ]
}
