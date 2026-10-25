import type { Season } from './catalog';

export function nextEpisode(seasons: Season[], season: number, episode: number) {
  return seasons.flatMap(s => s.episodes.map(e => ({ season: Number(s.seasonNumber), episode: Number(e.episodeNumber) })))
    .filter(e => Number.isInteger(e.episode) && e.episode > 0 && (e.season > season || e.season === season && e.episode > episode))
    .sort((a, b) => a.season - b.season || a.episode - b.episode)[0];
}
