import { AnimeStreamSource } from '../../../../base/AnimeStreamSource'

export class LuciferDonghuaSource extends AnimeStreamSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.luciferdonghua',
      'LuciferDonghua',
      '0.0.1',
      'https://luciferdonghua.in',
      'en',
      'ma.autakimi.extension.en.luciferdonghua',
      false
    )
  }
}

export const config = {
  name: 'LuciferDonghua',
  pkg: 'ma.autakimi.extension.en.luciferdonghua',
  lang: 'en',
  version: '0.0.1',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  mediaType: 'anime',
  baseClass: 'Native',
  sources: [
    {
      name: 'LuciferDonghua',
      lang: 'en',
      id: '8901234567890123402',
      baseUrl: 'https://luciferdonghua.in'
    }
  ]
}
