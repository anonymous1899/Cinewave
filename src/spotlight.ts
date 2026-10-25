import type { Movie, Shelf } from './catalog';
export function spotlight(sections: Shelf[], offset: number, count = 8): Movie[] {
  const seen = new Set<string>();
  const pool: Movie[] = [];
  // Interleave films, series and genres instead of repeating the first shelf.
  const longest = Math.max(0, ...sections.map(s => s.items.length));
  for (let i = 0; i < longest; i++) for (const section of sections) {
    const movie = section.items[i];
    if (movie && !seen.has(movie.id) && (movie.poster || movie.backdrop)) { seen.add(movie.id); pool.push(movie); }
  }
  if (!pool.length) return [];
  // Prefer complete, rated widescreen artwork, retaining sparse catalogues as a fallback.
  const preferred = pool.filter(movie => movie.backdrop && movie.title && movie.title !== 'Untitled' && !movie.title.endsWith('...') && Number(movie.score) > 0);
  const selection = preferred.length >= 3 ? preferred : pool;
  const start = ((offset % selection.length) + selection.length) % selection.length;
  return [...selection.slice(start), ...selection.slice(0, start)].slice(0, count);
}
