import type { ISourceAdapter, Manga, Chapter, MangaPage, FetchOptions } from '../../../../types'
import { safeUrl } from '../../../../base/urlUtils'

export class Azora implements ISourceAdapter {
  public id = 'ma.autakimi.extension.ar.azora'
  public name = 'Azora'
  public mediaType: 'manga' | 'anime' = 'manga'
  public version = '0.0.2'
  public theme = 'custom-api'
  public baseUrl = 'https://azorafly.com'
  public lang = 'ar'
  public icon = 'ma.autakimi.extension.ar.azora'
  public nsfw = false

  private apiUrl = 'https://api.azorafly.com/api'
  private ua =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

  private async fetchJson(url: string): Promise<any | null> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': this.ua,
          Accept: 'application/json',
          Origin: this.baseUrl,
          Referer: `${this.baseUrl}/`
        }
      })
      if (!res.ok) return null
      return await res.json()
    } catch {
      return null
    }
  }

  private mapStatus(raw?: string): string {
    const s = (raw || '').toUpperCase()
    if (s.includes('COMPLET')) return 'Completed'
    if (s.includes('HIATUS')) return 'On Hiatus'
    if (s.includes('DROP') || s.includes('CANCEL')) return 'Cancelled'
    return 'Ongoing'
  }

  private async querySeries(
    page: number,
    orderBy: 'totalViews' | 'updatedAt',
    searchTerm?: string
  ): Promise<MangaPage> {
    const perPage = 24
    const params = new URLSearchParams({
      page: String(Math.max(1, page)),
      perPage: String(perPage),
      orderBy
    })
    if (searchTerm) params.set('searchTerm', searchTerm)
    const data = await this.fetchJson(`${this.apiUrl}/query?${params.toString()}`)
    const posts: any[] = data?.posts || []
    const total = Number(data?.totalCount || 0)

    const manga: Manga[] = posts
      .filter((p) => !p.isNovel && p.slug)
      .map((p) => ({
        id: String(p.id),
        title: p.postTitle || p.slug,
        coverUrl: p.featuredImage || '',
        url: `${this.baseUrl}/series/${p.slug}`,
        status: this.mapStatus(p.seriesStatus),
        genres: Array.isArray(p.genres) ? p.genres.map((g: any) => g.name).filter(Boolean) : [],
        pkg: this.id
      }))

    return {
      manga,
      hasNextPage: page * perPage < total
    }
  }

  async fetchPopular(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.querySeries(page, 'totalViews')
  }

  async fetchLatest(page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.querySeries(page, 'updatedAt')
  }

  async searchManga(query: string, page: number, _extraArgs?: FetchOptions): Promise<MangaPage> {
    return this.querySeries(page, 'totalViews', query)
  }

  private extractSlug(urlOrId: string): string {
    if (!urlOrId.startsWith('http')) return urlOrId
    const parts = urlOrId.split('/').filter(Boolean)
    return parts[parts.length - 1] || ''
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const slug = this.extractSlug(manga.url || manga.id)
    if (!slug) return manga
    const data = await this.fetchJson(`${this.apiUrl}/post?postSlug=${encodeURIComponent(slug)}`)
    const post = data?.post
    if (!post) return manga
    const description = (post.postContent || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    return {
      ...manga,
      id: String(post.id),
      title: post.postTitle || manga.title,
      coverUrl: post.featuredImage || manga.coverUrl,
      description: description || manga.description,
      status: this.mapStatus(post.seriesStatus),
      author: post.author || undefined,
      artist: post.artist || undefined,
      genres: Array.isArray(post.genres)
        ? post.genres.map((g: any) => g.name).filter(Boolean)
        : manga.genres
    }
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.extractSlug(mangaUrl)
    let postId = /^\d+$/.test(slug) ? slug : ''
    let resolvedSlug = slug

    if (!postId && slug) {
      const postData = await this.fetchJson(
        `${this.apiUrl}/post?postSlug=${encodeURIComponent(slug)}`
      )
      postId = postData?.post?.id ? String(postData.post.id) : ''
      resolvedSlug = postData?.post?.slug || slug
    }
    if (!postId) return []

    const rawChapters: any[] = []
    const take = 100
    for (let skip = 0; skip < 500; skip += take) {
      const data = await this.fetchJson(
        `${this.apiUrl}/chapters?postId=${encodeURIComponent(postId)}&skip=${skip}&take=${take}&order=desc`
      )
      const batch: any[] = data?.post?.chapters || []
      if (batch.length === 0) break
      rawChapters.push(...batch)
      if (batch.length < take) break
    }

    return rawChapters
      .filter((ch) => !ch.isPermanentlyLocked)
      .map((ch) => {
        const num = typeof ch.number === 'number' ? ch.number : parseFloat(String(ch.number || '0'))
        const title = ch.title ? `الفصل ${num} - ${ch.title}` : `الفصل ${num}`
        const chUrl = `${this.baseUrl}/series/${resolvedSlug}/${ch.slug}`
        return {
          id: chUrl,
          title,
          url: chUrl,
          number: isNaN(num) ? 0 : num,
          date: ch.createdAt || undefined
        }
      })
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    try {
      const res = await fetch(chapterUrl, {
        headers: {
          'User-Agent': this.ua,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          Referer: `${this.baseUrl}/`
        }
      })
      if (!res.ok) return []
      const html = await res.text()
      const matches =
        html.match(
          /https:\/\/storage\.azorafly\.com\/(?:upload\/series|WP-manga\/data)\/[^"'\s\\<>]+\.(?:jpg|jpeg|png|webp)/gi
        ) || []
      const pages: string[] = []
      const seen = new Set<string>()
      for (const raw of matches) {
        const url = safeUrl(raw, this.baseUrl)
        if (!url || seen.has(url) || url.includes('/featured/')) continue
        seen.add(url)
        pages.push(url)
      }
      return pages
    } catch {
      return []
    }
  }
}

export const config = {
  name: 'Azora',
  pkg: 'ma.autakimi.extension.ar.azora',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  baseClass: 'Native',
  sources: [
    {
      name: 'Azora',
      lang: 'ar',
      id: '2482399499047903203',
      baseUrl: 'https://azorafly.com'
    }
  ]
}
