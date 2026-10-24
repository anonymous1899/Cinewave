export type AudioResource = { subjectId: string; resourceId?: string; label: string; type: 'dub' | 'resource' };
export type Movie = {
  tmdbId?: number; tmdbType?: 'movie' | 'tv'; id: string; title: string; poster: string; score: string; year: string;
  description: string; series: boolean; runtime: string;
  cast?: { name: string; role: string; avatar: string }[];
  provider?: 'watchmode' | 'moviebox' | 'archive'; rights?: string; itemUrl?: string; backdrop?: string;
  languages?: AudioResource[]; related?: Movie[]; genres?: string[]; country?: string;
};
export type Shelf = { title: string; items: Movie[] };
export type Season = { seasonNumber: number; episodes: { episodeNumber: string; title: string; id: string }[] };
export type Stream = { url: string; cookie?: string; isHls?: boolean; qualityList?: string[]; duration?: number; variants?: { id: string; label: string }[]; selectedVariant?: string };

// Confirmed upstream 23-second update notice, shared across unrelated titles.
// Match the specific asset rather than rejecting every short video or /other/ URL.
const NOTICE_ASSETS = new Set(['80da52722ee7de7a4303290af6783424.mp4']);
export function validateStream(data: Stream): Stream {
  let url: URL;
  try { url = new URL(data.url); } catch { throw new Error('The backend did not return a playable stream.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('The backend did not return a playable stream.');
  const asset = url.pathname.split('/').pop()?.toLowerCase() || '';
  if (NOTICE_ASSETS.has(asset)) throw new Error('MovieBox returned its discontinued-version notice instead of this title. The upstream playback integration needs an update.');
  return data;
}

type Obj = Record<string, any>;
const object = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {};
const image = (v: unknown): string => {
  const s = typeof v === 'string' ? v : object(v).url || '';
  return s.startsWith('//') ? `https:${s}` : /^https?:\/\//.test(s) ? s : '';
};
function audioResources(value: unknown): AudioResource[] {
  if (!Array.isArray(value)) return [];
  const identifier = (v: unknown) => typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? String(v) : '';
  const result = new Map<string, AudioResource>();
  for (const entry of value) {
    const v = object(entry); const subjectId = identifier(v.subjectId); const resourceId = identifier(v.id);
    if (!subjectId || typeof v.name !== 'string' || !v.name.trim() || !['dub', 'resource'].includes(v.type) || (v.type === 'resource' && !resourceId)) continue;
    const choice: AudioResource = { subjectId, resourceId: resourceId || undefined, label: v.name.trim(), type: v.type };
    result.set(`${subjectId}:${resourceId}`, choice);
  }
  return [...result.values()];
}
export function movie(value: unknown): Movie | null {
  const wrapper = object(value);
  const v = wrapper.subject ? object(wrapper.subject) : wrapper;
  const id = String(v.subjectId || v.id || '');
  const title = String(v.title || v.name || '').trim();
  if (!id || id === '0' || !title || title === 'Unknown' || (v.actionType && v.actionType !== 'movie') || v.isCollection || v.isPost) return null;
  return { tmdbId: Number.isSafeInteger(Number(v.tmdbId)) && Number(v.tmdbId) > 0 ? Number(v.tmdbId) : undefined, tmdbType: v.tmdbType === 'movie' || v.tmdbType === 'tv' ? v.tmdbType : undefined, id, title: String(v.title || v.name || 'Untitled'), poster: image(v.poster || v.cover),
    score: String(v.score || v.imdbRatingValue || ''), year: String(v.releaseTime || v.releaseDate || '').slice(0, 4),
    description: String(v.description || ''), series: String(v.subjectType) === '2', runtime: String(v.runtime || ''),
    provider: v.provider === 'archive' ? 'archive' : v.provider === 'watchmode' ? 'watchmode' : 'moviebox', rights: String(v.rights || ''), itemUrl: image(v.itemUrl), backdrop: image(v.backdrop),
    languages: audioResources(v.languages),
    related: Array.isArray(v.related) ? items(v.related) : [],
    genres: Array.isArray(v.genres) ? v.genres.filter((genre: unknown) => typeof genre === 'string') : [], country: typeof v.country === 'string' ? v.country : '',
    cast: Array.isArray(v.cast) ? v.cast.map((c: Obj) => ({ name: String(c.name || ''), role: String(c.role || ''), avatar: image(c.avatar) })) : [] };
}
export function items(value: unknown): Movie[] {
  const v = object(value);
  const source = Array.isArray(value) ? value : v.items || v.list || v.subjects || v.results || v.data || [];
  if (!Array.isArray(source)) return items(source);
  const seen = new Set<string>();
  return source.map(movie).filter((m): m is Movie => !!m && !seen.has(m.id) && !!seen.add(m.id));
}
export function shelves(value: unknown): Shelf[] {
  const v = object(value);
  const source = Array.isArray(value) ? value : v.list || v.data || [];
  if (!Array.isArray(source)) return shelves(source);
  const sections = source.filter(x => x && (Array.isArray(x.items) || Array.isArray(x.list))).map(x => ({ title: /banner/i.test(x.title || x.name || '') ? 'Featured picks' : String(x.title || x.name || 'Discover'), items: items(x) })).filter(x => x.items.length);
  return sections.length ? sections : items(source).length ? [{ title: 'Discover', items: items(source) }] : [];
}
export function backendUrl(input: string): string {
  const u = new URL(input.trim());
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error('Enter an HTTP or HTTPS backend URL without credentials or query parameters.');
  return u.toString().replace(/\/+$/, '');
}
