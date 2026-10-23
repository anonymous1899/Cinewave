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
  const start = ((offset % pool.length) + pool.length) % pool.length;
  return [...pool.slice(start), ...pool.slice(0, start)].slice(0, count);
}
