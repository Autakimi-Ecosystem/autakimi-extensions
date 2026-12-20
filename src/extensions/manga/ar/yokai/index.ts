import { BloggerSource } from '../../../../base/BloggerSource'

export class Yokai extends BloggerSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.yokai',
      'Yokai',
      '0.0.2',
      'https://yokai-team.blogspot.com',
      'ar',
      'ma.autakimi.extension.ar.yokai',
      false,
      'Series'
    )
  }
}

export const config = {
  name: 'Yokai',
  pkg: 'ma.autakimi.extension.ar.yokai',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Yokai',
      lang: 'ar',
      id: '4337506350787725909',
      baseUrl: 'https://yokai-team.blogspot.com'
    }
  ]
}
