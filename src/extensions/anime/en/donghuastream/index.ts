import { AnimeStreamSource } from '../../../../base/AnimeStreamSource'

export class DonghuaStreamSource extends AnimeStreamSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.donghuastream',
      'DonghuaStream',
      '0.0.1',
      'https://donghuastream.org',
      'en',
      'ma.autakimi.extension.en.donghuastream',
      false
    )
  }
}

export const config = {
  name: 'DonghuaStream',
  pkg: 'ma.autakimi.extension.en.donghuastream',
  lang: 'en',
  version: '0.0.1',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  mediaType: 'anime',
  baseClass: 'Native',
  sources: [
    {
      name: 'DonghuaStream',
      lang: 'en',
      id: '8901234567890123404',
      baseUrl: 'https://donghuastream.org'
    }
  ]
}
