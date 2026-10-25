export const categories = [
  ['home', 'For you'], ['movies', 'Movies'], ['western', 'TV series'],
  ['anime', 'Animation'], ['rankings', 'Top rated'], ['bollywood', 'Bollywood'],
  ['hollywood', 'Hollywood'], ['korean', 'Korean Dramas'],
  ['international', 'International Movies'], ['anime-jp', 'Anime'],
  ['worldwide', 'Trending Worldwide'], ['archive', 'Classics'],
];

export function categoryForShelf(title: string, fallback: string): string {
  return ({ 'Popular movies': 'movies', 'Popular series': 'western', 'Action & adventure': 'action', 'Comedy night': 'comedy' } as Record<string, string>)[title]
    || categories.find(([, label]) => label === title)?.[0] || fallback;
}
