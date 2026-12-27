import { ISourceAdapter, Manga, Chapter, MangaPage, FetchOptions, StreamingServer } from '../types'
import { safeUrl } from './urlUtils'

export { safeUrl }

/**
 * Base class for anime streaming sources.
 * Treats anime series like "manga" and episodes like "chapters".
 */
export abstract class AnimeSource implements ISourceAdapter {
  public theme: string = 'anime'
  public mediaType: 'manga' | 'anime' = 'anime'

  constructor(
    public id: string,
    public name: string,
    public version: string,
    public baseUrl: string,
    public lang: string,
    public icon: string,
    public nsfw: boolean = false
  ) {}

  public isCfChallengePage(html?: string): boolean {
    if (!html) return false
    const lower = html.toLowerCase()
    return (
      lower.includes('challenges.cloudflare.com') ||
      lower.includes('cf-browser-verification') ||
      lower.includes('turnstile') ||
      lower.includes('just a moment') ||
      lower.includes('checking your browser') ||
      lower.includes('verifying you are human') ||
      html.includes('لحظة واحدة من فضلك') ||
      html.includes('التحقق من أنك إنسان') ||
      html.includes('جاري التحقق') ||
      html.includes('يرجى الانتظار')
    )
  }

  /**
   * Unpacks Dean Edwards `eval(function(p,a,c,k,e,d){...})` packed JavaScript blocks.
   */
  protected unpackPacker(html: string): string {
    const pMatch = html.match(
      /eval\(function\(p,a,c,k,e,d\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([\s\S]*?)'\.split\('\|'\)/
    )
    if (!pMatch) return ''
    let p = pMatch[1]
    const a = parseInt(pMatch[2], 10)
    let c = parseInt(pMatch[3], 10)
    const k = pMatch[4].split('|')
    if (!a || !c) return ''
    while (c--) {
      if (k[c]) {
        p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c])
      }
    }
    return p
  }

  /**
   * Helper to resolve common third-party embeds (Vidmoly, Uqload, Mp4Upload, Sendvid,
   * StreamWish/VidHide/EarnVids/Filelions, Filemoon, DoodStream, Sibnet, Videa,
   * Streamtape, Dailymotion, Rumble, YourUpload, VOE, Ok.ru, etc.)
   * into direct HLS (.m3u8) or direct video (.mp4) streams for native playback.
   */
  public async resolveDirectStream(
    embedUrl: string
  ): Promise<{ url: string; type: 'hls' | 'mp4'; headers?: Record<string, string> } | null> {
    try {
      if (!embedUrl || !embedUrl.startsWith('http')) return null
      const cleanEmbedUrl = embedUrl.split('?')[0]
      const lower = cleanEmbedUrl.toLowerCase()

      let embedOrigin = ''
      try {
        const u = new URL(cleanEmbedUrl)
        embedOrigin = `${u.protocol}//${u.host}/`
      } catch {}

      const refHeader = {
        Referer: embedOrigin || (this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`)
      }

      // 0. Anime4Up & Site-specific player.php (HLS proxy & direct stream decoder)
      if (embedUrl.includes('player.php')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          if (
            html.includes('<div class="dead-notice">') ||
            html.includes('تم حذف الملف من المصدر')
          ) {
            return null
          }
          const sourceMatch = html.match(/sourceUrl\s*=\s*"([^"]+)"/)
          const typeMatch = html.match(/streamType\s*=\s*"([^"]+)"/)
          if (sourceMatch) {
            const rawSource = sourceMatch[1].replace(/\\/g, '')
            const isMp4 =
              (typeMatch && typeMatch[1] === 'mp4') ||
              rawSource.includes('.mp4') ||
              rawSource.includes('stream_proxy')
            return {
              url: rawSource,
              type: isMp4 ? 'mp4' : 'hls',
              headers: { Referer: this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/` }
            }
          }
          const iframeMatch = html.match(/<iframe[^>]+src=["']([^"']+)["']/i)
          if (iframeMatch) {
            let innerSrc = iframeMatch[1]
            if (innerSrc.startsWith('//')) innerSrc = `https:${innerSrc}`
            else if (innerSrc.startsWith('/')) innerSrc = `${this.baseUrl}${innerSrc}`
            const subRes = await this.resolveDirectStream(innerSrc)
            if (subRes) return subRes
          }
        }
      }

      // 1. Vidmoly (.m3u8)
      if (lower.includes('vidmoly')) {
        let targetUrl = cleanEmbedUrl
        if (targetUrl.includes('/w/')) {
          targetUrl = targetUrl.replace('/w/', '/embed-') + '.html'
        }
        const html = await this.fetchHtml(targetUrl, { headers: refHeader })
        if (html) {
          const m3u8Match =
            html.match(/file\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/) ||
            html.match(/sources\s*:\s*\[\{\s*file:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/) ||
            html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/)
          if (m3u8Match) {
            return {
              url: m3u8Match[1],
              type: 'hls',
              headers: { Referer: embedOrigin || 'https://vidmoly.to/' }
            }
          }
        }
      }

      // 2. Uqload (.m3u8)
      if (lower.includes('uqload')) {
        const codeMatch =
          cleanEmbedUrl.match(/(?:embed-|[\/=])([a-zA-Z0-9]{8,24})(?:\.html|\/|$)/) ||
          cleanEmbedUrl.match(/\/([a-zA-Z0-9]+)(?:\?|\.html|$)/)
        if (codeMatch) {
          const code = codeMatch[1]
          const postOrigin = embedOrigin ? embedOrigin.replace(/\/$/, '') : 'https://uqload.vc'
          const postUrl = `${postOrigin}/dl`
          const html = await this.fetchHtml(postUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Referer: cleanEmbedUrl
            },
            body: `op=embed&file_code=${code}&auto=1&referer=`
          } as any)
          if (html) {
            const unpacked = this.unpackPacker(html)
            const m3u8 = (unpacked || html).match(/https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/)
            if (m3u8) {
              return {
                url: m3u8[0],
                type: 'hls',
                headers: { Referer: embedOrigin || 'https://uqload.vc/' }
              }
            }
          }
        }
      }

      // 3. MP4Upload (.mp4)
      if (lower.includes('mp4upload')) {
        const html = await this.fetchHtml(cleanEmbedUrl, { headers: refHeader })
        if (html) {
          const mp4Match =
            html.match(/player\.src\(\s*['"]([^'"]+\.mp4(?:\?[^'"]*)?)['"]\s*\)/i) ||
            html.match(/src\s*:\s*['"](https?:\/\/[^'"]+\.mp4(?:\?[^'"]*)?)['"]/i) ||
            html.match(/(https?:\/\/[^"'\s]+\.mp4(?:\?[^"'\s]*)?)(?=["'\s<>)]|$)/i)
          if (mp4Match) {
            return {
              url: mp4Match[1],
              type: 'mp4',
              headers: { Referer: 'https://www.mp4upload.com/' }
            }
          }
        }
      }

      // 4. Sendvid (.mp4)
      if (lower.includes('sendvid')) {
        const cleanUrl = cleanEmbedUrl.replace(/\.html$/, '')
        const html = await this.fetchHtml(cleanUrl, { headers: refHeader })
        if (html) {
          const lowerHtml = html.toLowerCase()
          const isUnavailable =
            lowerHtml.includes('temporarily unavailable') ||
            lowerHtml.includes('video not found') ||
            lowerHtml.includes('has been deleted') ||
            lowerHtml.includes('has been removed') ||
            lowerHtml.includes('file was deleted') ||
            lowerHtml.includes('error_video')
          if (isUnavailable) {
            return null
          }
          const mp4Match =
            html.match(
              /(https?:\/\/videos\d*\.sendvid\.com\/[^"'\s]+\.mp4(?:\?[^"'\s]*)?)(?=["'\s<>)]|$)/i
            ) || html.match(/(https?:\/\/[^"'\s]+\.mp4(?:\?[^"'\s]*)?)(?=["'\s<>)]|$)/i)
          if (mp4Match) {
            const mp4Url = mp4Match[1]
            if (
              /(?:unavailable|not_available|placeholder|error\.mp4|deleted\.mp4|removed\.mp4)/i.test(
                mp4Url
              )
            ) {
              return null
            }
            return { url: mp4Url, type: 'mp4' }
          }
        }
      }

      // 5. LuluStream (.m3u8)
      if (lower.includes('lulustream') || lower.includes('morencius')) {
        const html = await this.fetchHtml(cleanEmbedUrl, { headers: refHeader })
        if (html) {
          const m3u8Match =
            html.match(/sources\s*:\s*\[\{\s*file:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/) ||
            html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/)
          if (m3u8Match) {
            return { url: m3u8Match[1], type: 'hls' }
          }
        }
      }

      // 6. VOE (voe.sx / arianathankspecial)
      if (
        lower.includes('voe.sx') ||
        lower.includes('arianathankspecial') ||
        lower.includes('voe-network')
      ) {
        const html = await this.fetchHtml(cleanEmbedUrl, { headers: refHeader })
        if (html) {
          const redirectMatch = html.match(/window\.location\.href\s*=\s*['"]([^'"]+)['"]/)
          if (redirectMatch) {
            return this.resolveDirectStream(redirectMatch[1])
          }
          // Modern VOE obfuscated <script type="application/json">["..."]</script> payload
          const jsonScriptMatch = html.match(
            /<script[^>]+type=["']application\/json["'][^>]*>\s*(\["[^"]+"\])\s*<\/script>/i
          )
          if (jsonScriptMatch) {
            try {
              const arr = JSON.parse(jsonScriptMatch[1])
              if (Array.isArray(arr) && typeof arr[0] === 'string') {
                // Step 1: ROT13
                let step = arr[0].replace(/[a-zA-Z]/g, (c) => {
                  const base = c <= 'Z' ? 65 : 97
                  return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base)
                })
                // Step 2: Strip junk delimiter tokens
                for (const tok of ['@$', '^^', '~@', '%?', '*~', '!!', '#&']) {
                  step = step.split(tok).join('')
                }
                // Step 3: Base64 decode -> shift char codes by -3 -> reverse -> Base64 decode
                const b64Decode = (v: string): string =>
                  typeof atob === 'function' ? atob(v) : Buffer.from(v, 'base64').toString('utf8')
                step = b64Decode(step)
                step = Array.from(step, (ch) => String.fromCharCode(ch.charCodeAt(0) - 3)).join('')
                step = step.split('').reverse().join('')
                const parsed = JSON.parse(b64Decode(step))
                const streamUrl = parsed?.source || parsed?.hls || parsed?.direct_access_url
                if (typeof streamUrl === 'string' && streamUrl.startsWith('http')) {
                  return {
                    url: streamUrl,
                    type: streamUrl.includes('.mp4') ? 'mp4' : 'hls',
                    headers: { Referer: embedOrigin || cleanEmbedUrl }
                  }
                }
              }
            } catch {}
          }
          // Legacy plain/base64 hls source fallback
          const m3u8Match =
            html.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/) ||
            html.match(/['"]hls['"]\s*:\s*['"]([^'"]+)['"]/)
          if (m3u8Match) {
            let candidate = m3u8Match[1]
            if (!candidate.startsWith('http')) {
              try {
                candidate =
                  typeof atob === 'function'
                    ? atob(candidate)
                    : Buffer.from(candidate, 'base64').toString('utf8')
              } catch {}
            }
            if (candidate.startsWith('http')) {
              return {
                url: candidate,
                type: 'hls',
                headers: { Referer: embedOrigin || cleanEmbedUrl }
              }
            }
          }
        }
      }

      // 7. Ok.ru (Odnoklassniki / VK Video) (.mp4 / .m3u8)
      if (lower.includes('ok.ru') || lower.includes('odnoklassniki')) {
        let okUrl = cleanEmbedUrl
        if (okUrl.startsWith('//')) okUrl = `https:${okUrl}`
        const html = await this.fetchHtml(okUrl, { headers: refHeader })
        if (html) {
          const dataOptions = html.match(/data-options=["']([^"']+)["']/i)
          if (dataOptions) {
            try {
              const unescaped = dataOptions[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')
              const parsed = JSON.parse(unescaped)
              const meta =
                typeof parsed.flashvars?.metadata === 'string'
                  ? JSON.parse(parsed.flashvars.metadata)
                  : parsed.flashvars?.metadata
              // 1. Prefer HLS (.m3u8) for smooth chunked buffering, instantaneous seeking, and adaptive bitrate
              const hlsUrl = meta?.ondemandHls || meta?.hlsManifestUrl
              if (hlsUrl) {
                return {
                  url: hlsUrl,
                  type: 'hls',
                  headers: { Referer: 'https://ok.ru/' }
                }
              }

              // 2. Fallback to direct MP4 if HLS is unavailable
              if (meta?.videos && Array.isArray(meta.videos) && meta.videos.length > 0) {
                const priority = ['ultra', 'quad', 'full', 'hd', 'sd', 'low', 'lowest', 'mobile']
                const sorted = [...meta.videos].sort((a, b) => {
                  const aIdx = priority.indexOf(a.name)
                  const bIdx = priority.indexOf(b.name)
                  return (aIdx === -1 ? 99 : aIdx) - (bIdx === -1 ? 99 : bIdx)
                })
                const bestVideo = sorted[0]
                if (bestVideo?.url) {
                  return {
                    url: bestVideo.url,
                    type: 'mp4',
                    headers: { Referer: 'https://ok.ru/' }
                  }
                }
              }
            } catch {}
          }
        }
      }

      // 8. StreamWish / VidHide / EarnVids / Filelions / Smoothpre / Swiftplayers / Filemoon (.m3u8)
      if (
        /(?:streamwish|vidhide|earnvids|filelions|smoothpre|swiftplayers|filemoon|moonmov|wishfast|awish|dwish|sfastwish|flaswish|cdnwish|movhide|dintezuvio)/i.test(
          lower
        )
      ) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const unpacked = this.unpackPacker(html)
          const hay = unpacked ? `${unpacked}\n${html}` : html
          const m3u8Match =
            hay.match(/sources\s*:\s*\[\{\s*file\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/i) ||
            hay.match(/['"]hls\d*['"]\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i) ||
            hay.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/i) ||
            hay.match(/(https?:\/\/[^"'\s]+\.m3u8[^"'\s]*)/i)
          if (m3u8Match) {
            return {
              url: m3u8Match[1],
              type: 'hls',
              headers: { Referer: embedOrigin || cleanEmbedUrl }
            }
          }
        }
      }

      // 9. DoodStream (dood.*, d000d.*, ds2play.*, doods.*) (.mp4)
      if (/(?:dood|d000d|ds2play|doods)\./i.test(lower) || lower.includes('doodstream')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const passMatch = html.match(/\/pass_md5\/[^'"\s]+/)
          const tokenMatch = html.match(/[?&]token=([a-zA-Z0-9_-]+)/)
          if (passMatch && embedOrigin) {
            const origin = embedOrigin.replace(/\/$/, '')
            const baseStream = await this.fetchHtml(`${origin}${passMatch[0]}`, {
              headers: { Referer: embedUrl }
            })
            if (baseStream && baseStream.startsWith('http')) {
              const rand = 'autakimi01'
              const token = tokenMatch ? tokenMatch[1] : passMatch[0].split('/').pop() || ''
              return {
                url: `${baseStream.trim()}${rand}?token=${token}&expiry=${Date.now()}`,
                type: 'mp4',
                headers: { Referer: embedOrigin }
              }
            }
          }
        }
      }

      // 10. Sibnet (video.sibnet.ru) (.mp4)
      if (lower.includes('sibnet.ru')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const srcMatch = html.match(/player\.src\(\s*\[\s*\{\s*src\s*:\s*['"]([^'"]+)['"]/i)
          if (srcMatch) {
            const rawPath = srcMatch[1]
            const mp4Url = rawPath.startsWith('http')
              ? rawPath
              : `https://video.sibnet.ru${rawPath.startsWith('/') ? '' : '/'}${rawPath}`
            return {
              url: mp4Url,
              type: 'mp4',
              headers: { Referer: 'https://video.sibnet.ru/' }
            }
          }
        }
      }

      // 11. Videa (videa.hu) (.mp4)
      if (lower.includes('videa.hu')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const xmlMatch = html.match(/video_src['"]?\s*[:=]\s*['"]([^'"]+\.mp4[^'"]*)['"]/i)
          if (xmlMatch) {
            const raw = xmlMatch[1].replace(/\\u002F/g, '/').replace(/\\/g, '')
            return {
              url: raw.startsWith('//') ? `https:${raw}` : raw,
              type: 'mp4',
              headers: { Referer: 'https://videa.hu/' }
            }
          }
          const idMatch = embedUrl.match(/[?&]v=([a-zA-Z0-9]+)/)
          if (idMatch) {
            const xml = await this.fetchHtml(
              `https://videa.hu/player/xml?platform=desktop&v=${idMatch[1]}`,
              {
                headers: { Referer: 'https://videa.hu/' }
              }
            )
            if (xml) {
              const sourceMatch = xml.match(
                /<video_source[^>]*>(https?:\/\/[^<]+)<\/video_source>/i
              )
              if (sourceMatch) {
                return {
                  url: sourceMatch[1].replace(/&amp;/g, '&'),
                  type: 'mp4',
                  headers: { Referer: 'https://videa.hu/' }
                }
              }
            }
          }
        }
      }

      // 12. Streamtape (streamtape.*) (.mp4)
      if (lower.includes('streamtape')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const linkMatch =
            html.match(
              /document\.getElementById\(['"](?:robotlink|ideoolink)['"]\)\.innerHTML\s*=\s*['"]([^'"]+)['"]\s*\+\s*\(['"]([^'"]+)['"]\)\.substring\((\d+)\)/i
            ) ||
            html.match(
              /innerHTML\s*=\s*['"](\/\/streamtape\.[^'"]+)['"]\s*\+\s*\(['"]([^'"]+)['"]\)\.substring\((\d+)\)/i
            )
          if (linkMatch) {
            const prefix = linkMatch[1]
            const suffix = linkMatch[2].substring(parseInt(linkMatch[3], 10))
            const fullUrl = `${prefix}${suffix}`
            return {
              url: fullUrl.startsWith('//') ? `https:${fullUrl}` : fullUrl,
              type: 'mp4',
              headers: { Referer: embedOrigin || cleanEmbedUrl }
            }
          }
        }
      }

      // 13. Dailymotion (.m3u8)
      if (lower.includes('dailymotion.com') || lower.includes('dai.ly')) {
        const idMatch =
          embedUrl.match(/\/embed\/video\/([a-zA-Z0-9]+)/i) ||
          embedUrl.match(/\/video\/([a-zA-Z0-9]+)/i) ||
          embedUrl.match(/[?&]video=([a-zA-Z0-9]+)/i)
        if (idMatch) {
          const metaJson = await this.fetchHtml(
            `https://www.dailymotion.com/player/metadata/video/${idMatch[1]}`,
            { headers: { Referer: 'https://www.dailymotion.com/' } }
          )
          if (metaJson) {
            try {
              const meta = JSON.parse(metaJson)
              const autoUrl = meta?.qualities?.auto?.[0]?.url
              if (autoUrl && typeof autoUrl === 'string') {
                return {
                  url: autoUrl,
                  type: 'hls',
                  headers: { Referer: 'https://www.dailymotion.com/' }
                }
              }
            } catch {}
          }
        }
      }

      // 14. Rumble (.m3u8 / .mp4)
      if (lower.includes('rumble.com')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const hlsMatch = html.match(/"hls"\s*:\s*\{\s*"auto"\s*:\s*\{\s*"url"\s*:\s*"([^"]+)"/i)
          if (hlsMatch) {
            return {
              url: hlsMatch[1].replace(/\\/g, ''),
              type: 'hls',
              headers: { Referer: 'https://rumble.com/' }
            }
          }
          const mp4Match = html.match(/"mp4"\s*:\s*\{\s*"url"\s*:\s*"([^"]+\.mp4[^"]*)"/i)
          if (mp4Match) {
            return {
              url: mp4Match[1].replace(/\\/g, ''),
              type: 'mp4',
              headers: { Referer: 'https://rumble.com/' }
            }
          }
        }
      }

      // 15. YourUpload (.mp4)
      if (lower.includes('yourupload.com')) {
        const html = await this.fetchHtml(embedUrl, { headers: refHeader })
        if (html) {
          const fileMatch = html.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.mp4[^'"]*)['"]/i)
          if (fileMatch) {
            return {
              url: fileMatch[1],
              type: 'mp4',
              headers: { Referer: 'https://www.yourupload.com/' }
            }
          }
        }
      }
    } catch {}
    return null
  }

  public async resolveVidmolyStream(embedUrl: string): Promise<string | null> {
    const res = await this.resolveDirectStream(embedUrl)
    return res && res.type === 'hls' ? res.url : null
  }

  protected async fetchHtml(url: string, options: FetchOptions = {}): Promise<string> {
    if (!url) return ''

    const defaultHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      Referer: this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`,
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'ar,en-US;q=0.9,en;q=0.8',
      'Cache-Control': 'no-cache'
    }

    try {
      const res = await fetch(url, {
        ...options,
        headers: { ...defaultHeaders, ...options.headers }
      } as any)

      if (!res.ok) {
        const errorDetail =
          res.status === 403
            ? `HTTP 403 Forbidden / Cloudflare challenge triggered on ${url}`
            : res.status === 429
              ? `HTTP 429 Rate limited on ${url}`
              : `HTTP ${res.status} ${res.statusText} for ${url}`
        if (!options.silent) console.warn(`[${this.name}] ${errorDetail}`)
        if (options.throwOnError) {
          throw new Error(errorDetail)
        }
        return ''
      }

      return await res.text()
    } catch (e: any) {
      if (!options.silent) console.warn(`[${this.name}] Fetch error for ${url}: ${e.message}`)
      if (options.throwOnError) throw e
      return ''
    }
  }

  abstract fetchPopular(page: number, extraArgs?: FetchOptions): Promise<MangaPage>
  abstract fetchLatest(page: number, extraArgs?: FetchOptions): Promise<MangaPage>
  abstract searchManga(query: string, page: number, extraArgs?: FetchOptions): Promise<MangaPage>
  abstract fetchMangaDetails(manga: Manga): Promise<Manga>
  abstract fetchChapters(mangaUrl: string): Promise<Chapter[]>
  abstract fetchPages(episodeUrl: string): Promise<string[] | StreamingServer[]>
}
