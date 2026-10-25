import test from 'node:test';
import assert from 'node:assert/strict';
import { nextEpisode } from '../src/playerNavigation.ts';

test('next episode crosses season boundaries and hides at the end', () => {
  const seasons=[{seasonNumber:2,episodes:[{episodeNumber:'2'},{episodeNumber:'1'}]},{seasonNumber:1,episodes:[{episodeNumber:'2'},{episodeNumber:'1'}]}];
  assert.deepEqual(nextEpisode(seasons,1,1),{season:1,episode:2});
  assert.deepEqual(nextEpisode(seasons,1,2),{season:2,episode:1});
  assert.equal(nextEpisode(seasons,2,2),undefined);
  assert.equal(nextEpisode([],1,1),undefined);
});
