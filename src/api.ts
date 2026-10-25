import { backendUrl, items, movie, shelves, validateStream, type Movie, type Season, type Stream, type Shelf } from './catalog.ts';

export class Api {
  base: string;
  readonly provider = 'watchmode';
  private ready: Promise<unknown> | null = null;
  private collections = new Map<string, { at: number; shelves: Shelf[] }>();
  constructor(base: string) { this.base = backendUrl(base); }
  async request(path: string, signal?: AbortSignal, method = 'GET', body?: unknown): Promise<any> {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) controller.abort();
    signal?.addEventListener('abort', cancel);
    const timer = setTimeout(cancel, path.startsWith('/archive/stream/') ? 45000 : 15000);
    try {
      const response = await fetch(`${this.base}${path}`, { method, credentials: 'include', signal: controller.signal,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined });
      const data = await response.json().catch(() => { throw new Error('The server did not return JSON. Check the backend address.'); });
      if (!response.ok || (data.code !== undefined && Number(data.code) !== 0) || data.status === 'error')
        throw new Error(String(data.detail || data.message || data.msg || `Server error ${response.status}`));
      return data;
    } catch (error) {
      if (controller.signal.aborted && !signal?.aborted) throw new Error('The server took too long to respond. Try again.');
      if (error instanceof TypeError) throw new Error('Cannot reach your backend. Check its address, Wi-Fi connection, and server status.');
      throw error;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', cancel); }
  }
  async connect() {
    const result = await this.request('/health');
    if (result.status !== 'ok') throw new Error('This address is not a healthy Cinewave backend.');
    await this.request('/logout', undefined, 'POST');
    this.ready = null;
    await this.session();
  }
  async checkConnection(signal?: AbortSignal) {
    const health = await this.request('/health', signal);
    if (health.status !== 'ok') throw new Error('Cinewave is temporarily unavailable. Please try again.');
    if (health.configured === false) throw new Error(health.message || 'Cinewave’s service is not configured yet. Please try again later.');
    await this.session();
  }
  private session() {
    if (!this.ready) this.ready = this.request('/user-info').catch(e => { this.ready = null; throw e; });
    return this.ready;
  }
  cachedHome(category: string, page = 1): Shelf[] | undefined {
    const cached = this.collections.get(`${category}:${page}`);
    return cached && Date.now() - cached.at < 300000 ? cached.shelves : undefined;
  }
  async home(category: string, signal?: AbortSignal, page = 1, refresh = false) {
    const cached = !refresh && this.cachedHome(category, page);
    if (cached) return cached;
    await this.session();
    const result = shelves((await this.request(category === 'archive' ? '/archive' : `/discover/${category}?page=${page}`, signal)).data);
    if (!signal?.aborted) {
      const key = `${category}:${page}`;
      this.collections.delete(key);
      this.collections.set(key, { at: Date.now(), shelves: result });
      if (this.collections.size > 30) this.collections.delete(this.collections.keys().next().value!);
    }
    return result;
  }
  async portrait(name: string, signal?: AbortSignal): Promise<{ avatar: string; source: string }> { return (await this.request(`/portrait?name=${encodeURIComponent(name)}`, signal)).data; }
  async credits(id: string, signal?: AbortSignal): Promise<NonNullable<Movie['cast']>> { return (await this.request(`/credits/${encodeURIComponent(id)}`, signal)).data?.cast || []; }
  async recommendations(id: string, signal?: AbortSignal) { await this.session(); return items((await this.request(`/recommendations/${encodeURIComponent(id)}`, signal)).data); }
  async search(q: string, signal?: AbortSignal, source: 'watchmode' | 'archive' = 'watchmode') { await this.session(); return items((await this.request(`${source === 'archive' ? '/archive' : ''}/search?q=${encodeURIComponent(q)}`, signal)).data); }
  async detail(id: string, signal?: AbortSignal): Promise<Movie> {
    await this.session(); const data = movie((await this.request(`${id.startsWith('ia:') ? '/archive/detail/' + encodeURIComponent(id.slice(3)) : '/detail/' + encodeURIComponent(id)}`, signal)).data);
    if (!data) throw new Error('This title is unavailable.'); return data;
  }
  async episodes(id: string, signal?: AbortSignal): Promise<Season[]> {
    await this.session(); const data = (await this.request(`/episodes/${encodeURIComponent(id)}`, signal)).data;
    return Array.isArray(data?.seasons) ? data.seasons : [];
  }
  async playbackMetadata(initial: Movie, signal?: AbortSignal): Promise<Movie> {
    if (initial.provider === 'archive') throw new Error('Archive titles use the native player.');
    if (initial.tmdbId && Number.isSafeInteger(initial.tmdbId) && initial.tmdbId > 0) {
      if (initial.tmdbType && initial.tmdbType !== (initial.series ? 'tv' : 'movie')) throw new Error('This title has inconsistent TMDB metadata.');
      return initial;
    }
    if (initial.provider && initial.provider !== 'watchmode') throw new Error('This saved entry belongs to the previous catalogue. Find its current title in Search.');
    const detail = await this.detail(initial.id, signal);
    if (!detail.tmdbId || (detail.tmdbType && detail.tmdbType !== (detail.series ? 'tv' : 'movie'))) throw new Error('The catalogue has no verified TMDB playback ID for this title.');
    return detail;
  }

  async stream(id: string, season: number, episode: number, quality: string, signal?: AbortSignal): Promise<Stream> {
    if (!id.startsWith('ia:')) throw new Error('Movies and TV use the VidSrc embedded player.');
    await this.session();
    return validateStream(await this.request(`/archive/stream/${encodeURIComponent(id.slice(3))}?season=${season}&episode=${episode}&quality=${encodeURIComponent(quality)}`, signal));
  }
}
