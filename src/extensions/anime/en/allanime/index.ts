import { AnimeSource } from '../../../../base/AnimeSource'
import { Manga, MangaPage, Chapter, StreamingServer } from '../../../../types'

const ALLANIME_API = 'https://api.allanime.day/api'
const ALLANIME_REFERER = 'https://allmanga.to'
const ALLANIME_EMBED_HOST = 'https://allanime.day'

interface AllAnimeEdge {
  _id: string
  name?: string
  englishName?: string
  nativeName?: string
  thumbnail?: string
  description?: string
  status?: string
  score?: number
  genres?: string[]
  availableEpisodes?: { sub?: number; dub?: number; raw?: number }
  availableEpisodesDetail?: { sub?: string[]; dub?: string[]; raw?: string[] }
}

interface AllAnimeSourceUrl {
  sourceUrl?: string
  sourceName?: string
  type?: string
  priority?: number
}

interface ClockLink {
  link?: string
  hls?: boolean
  mp4?: boolean
  resolutionStr?: string
  fromCache?: string
}

/**
 * Decodes AllAnime's XOR-0x38 hex-encoded `--<hex>` sourceUrl strings.
 */
function decodeAllAnimeUrl(encoded: string): string {
  if (!encoded) return ''
  if (!encoded.startsWith('--')) return encoded
  const hex = encoded.slice(2)
  let out = ''
  for (let i = 0; i + 1 < hex.length; i += 2) {
    const byte = parseInt(hex.slice(i, i + 2), 16)
    if (Number.isNaN(byte)) continue
    out += String.fromCharCode(byte ^ 0x38)
  }
  return out
}

function normalizeThumbnail(thumb?: string): string {
  if (!thumb) return ''
  if (thumb.startsWith('http://') || thumb.startsWith('https://')) return thumb
  if (thumb.startsWith('//')) return `https:${thumb}`
  return `https://wp.youtube-anime.com/aln.youtube-anime.com/${thumb.replace(/^\/+/, '')}`
}

function extractShowId(urlOrId: string): string {
  if (!urlOrId) return ''
  try {
    if (urlOrId.startsWith('http')) {
      const u = new URL(urlOrId)
      const parts = u.pathname.split('/').filter(Boolean)
      const bangumiIdx = parts.indexOf('bangumi')
      if (bangumiIdx >= 0 && parts[bangumiIdx + 1]) {
        return parts[bangumiIdx + 1]
      }
      return parts[parts.length - 1] || urlOrId
    }
  } catch {
    // fall through
  }
  return urlOrId.split('?')[0]
}

/**
 * AllAnime English anime streaming source (https://allmanga.to / https://api.allanime.day).
 */
export class AllAnimeSource extends AnimeSource {
  constructor() {
    super(
      'ma.autakimi.extension.en.allanime',
      'AllAnime',
      '0.0.1',
      'https://allmanga.to',
      'en',
      'ma.autakimi.extension.en.allanime',
      false
    )
  }

  override getFeedLabels(): Record<string, string> {
    return {
      popular: 'Popular',
      latest: 'Latest Updates',
      search: 'Search'
    }
  }

  private async queryGraphQL<T = any>(
    query: string,
    variables: Record<string, unknown>
  ): Promise<{ data?: T; error?: string }> {
    const url = `${ALLANIME_API}?variables=${encodeURIComponent(JSON.stringify(variables))}&query=${encodeURIComponent(query)}`
    const text = await this.fetchHtml(url, {
      headers: {
        Referer: ALLANIME_REFERER,
        Accept: 'application/json'
      }
    })
    if (!text) return { error: 'Empty response from AllAnime API' }
    if (this.isCfChallengePage(text)) {
      return { error: '403 Forbidden (Cloudflare)' }
    }
    try {
      const parsed = JSON.parse(text)
      return { data: parsed?.data }
    } catch {
      return { error: 'Failed to parse AllAnime API response' }
    }
  }

  private mapEdgeToManga(edge: AllAnimeEdge): Manga {
    const title = (edge.englishName || edge.name || edge.nativeName || 'Unknown').trim()
    const url = `${this.baseUrl}/bangumi/${edge._id}`
    const subCount = edge.availableEpisodes?.sub || 0
    const dubCount = edge.availableEpisodes?.dub || 0
    const badgeParts: string[] = []
    if (subCount > 0) badgeParts.push(`SUB ${subCount}`)
    if (dubCount > 0) badgeParts.push(`DUB ${dubCount}`)

    return {
      id: url,
      title,
      coverUrl: normalizeThumbnail(edge.thumbnail),
      url,
      status: edge.status || badgeParts.join(' · ') || undefined,
      description: edge.description ? edge.description.replace(/<[^>]+>/g, '').trim() : undefined,
      genres: Array.isArray(edge.genres) ? edge.genres : undefined,
      type: 'anime'
    }
  }

  private async fetchShows(searchInput: Record<string, unknown>, page: number): Promise<MangaPage> {
    const limit = 26
    const query = `query($search:SearchInput,$limit:Int,$page:Int,$translationType:VaildTranslationTypeEnumType,$countryOrigin:VaildCountryOriginEnumType){shows(search:$search,limit:$limit,page:$page,translationType:$translationType,countryOrigin:$countryOrigin){edges{_id name englishName nativeName thumbnail availableEpisodes status genres}}}`
    const res = await this.queryGraphQL<{ shows?: { edges?: AllAnimeEdge[] } }>(query, {
      search: searchInput,
      limit,
      page,
      translationType: 'sub',
      countryOrigin: 'ALL'
    })

    if (res.error) {
      return { manga: [], hasNextPage: false, error: res.error } as MangaPage
    }

    const edges = res.data?.shows?.edges || []
    return {
      manga: edges.map((e) => this.mapEdgeToManga(e)),
      hasNextPage: edges.length >= limit
    }
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    return this.fetchShows({ sortBy: 'Top', allowAdult: false, allowUnknown: false }, page)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    return this.fetchShows({ allowAdult: false, allowUnknown: false }, page)
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    if (!query || !query.trim()) return this.fetchPopular(page)
    return this.fetchShows({ query: query.trim(), allowAdult: false, allowUnknown: false }, page)
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const showId = extractShowId(manga.url || manga.id)
    if (!showId) return manga

    const query = `query($showId:String!){show(_id:$showId){_id name englishName nativeName thumbnail description status score genres availableEpisodes}}`
    const res = await this.queryGraphQL<{ show?: AllAnimeEdge }>(query, { showId })
    const show = res.data?.show
    if (!show) return manga

    const mapped = this.mapEdgeToManga(show)
    return {
      ...manga,
      ...mapped,
      coverUrl: mapped.coverUrl || manga.coverUrl
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const showId = extractShowId(mangaUrl)
    if (!showId) return []

    const query = `query($showId:String!){show(_id:$showId){_id availableEpisodesDetail}}`
    const res = await this.queryGraphQL<{ show?: AllAnimeEdge }>(query, { showId })
    const detail = res.data?.show?.availableEpisodesDetail
    if (!detail) return []

    const mode: 'sub' | 'dub' | 'raw' =
      detail.sub && detail.sub.length > 0
        ? 'sub'
        : detail.dub && detail.dub.length > 0
          ? 'dub'
          : 'raw'
    const epList = detail[mode] || []

    const chapters: Chapter[] = epList.map((epStr) => {
      const num = parseFloat(epStr)
      const epUrl = `${this.baseUrl}/bangumi/${showId}?ep=${encodeURIComponent(epStr)}&mode=${mode}`
      return {
        id: epUrl,
        title: `Episode ${epStr}`,
        url: epUrl,
        number: Number.isNaN(num) ? 0 : num
      }
    })

    return chapters.sort((a, b) => Number(b.number) - Number(a.number))
  }

  async fetchPages(chapterUrl: string): Promise<StreamingServer[]> {
    const showId = extractShowId(chapterUrl)
    if (!showId) return []

    let ep = '1'
    let mode = 'sub'
    try {
      const u = new URL(chapterUrl)
      ep = u.searchParams.get('ep') || '1'
      mode = u.searchParams.get('mode') || 'sub'
    } catch {
      // keep defaults
    }

    const query = `query($showId:String!,$translationType:VaildTranslationTypeEnumType!,$episodeString:String!){episode(showId:$showId,translationType:$translationType,episodeString:$episodeString){episodeString sourceUrls}}`
    const res = await this.queryGraphQL<{ episode?: { sourceUrls?: AllAnimeSourceUrl[] } }>(query, {
      showId,
      translationType: mode,
      episodeString: ep
    })

    const sources = res.data?.episode?.sourceUrls || []
    const servers: StreamingServer[] = []
    const seen = new Set<string>()

    for (const src of sources) {
      const raw = src.sourceUrl || ''
      if (!raw) continue
      const decoded = decodeAllAnimeUrl(raw)
      if (!decoded) continue

      const label = src.sourceName || 'AllAnime'

      // Resolve AllAnime clock API endpoints to direct HLS/MP4 URLs
      if (decoded.startsWith('/apivtwo/clock')) {
        const clockPath = decoded.replace('/apivtwo/clock', '/apivtwo/clock.json')
        const clockUrl = `${ALLANIME_EMBED_HOST}${clockPath}`
        const clockText = await this.fetchHtml(clockUrl, {
          headers: { Referer: ALLANIME_REFERER }
        })
        if (clockText) {
          try {
            const clockJson = JSON.parse(clockText)
            const links: ClockLink[] = Array.isArray(clockJson?.links) ? clockJson.links : []
            for (const item of links) {
              const linkUrl = item.link || ''
              if (!linkUrl || !linkUrl.startsWith('http') || seen.has(linkUrl)) continue
              seen.add(linkUrl)
              const isHls = item.hls || linkUrl.includes('.m3u8')
              const resTag = item.resolutionStr ? ` (${item.resolutionStr})` : ''
              servers.push({
                name: `${label}${resTag} ⚡ Direct`,
                url: linkUrl,
                type: isHls ? 'hls' : 'mp4',
                headers: { Referer: ALLANIME_REFERER }
              })
            }
          } catch {
            // ignore malformed clock JSON
          }
        }
        continue
      }

      if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
        if (seen.has(decoded)) continue
        seen.add(decoded)
        const direct = await this.resolveDirectStream(decoded)
        if (direct) {
          servers.push({
            name: `${label} ⚡ Direct`,
            url: direct.url,
            type: direct.type,
            headers: direct.headers
          })
        } else {
          servers.push({
            name: label,
            url: decoded,
            type: decoded.includes('.m3u8') ? 'hls' : decoded.includes('.mp4') ? 'mp4' : 'embed',
            headers: { Referer: ALLANIME_REFERER }
          })
        }
      }
    }

    return servers
  }
}

export const config = {
  name: 'AllAnime',
  pkg: 'ma.autakimi.extension.en.allanime',
  lang: 'en',
  type: 'anime',
  version: '0.0.1',
  status: 'supported',
  isFullySupported: true,
  baseClass: 'Native',
  sources: [{ name: 'AllAnime', id: 'allanime-en', baseUrl: 'https://allmanga.to' }]
}
