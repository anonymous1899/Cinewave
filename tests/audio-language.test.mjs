import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLanguage, languageName, audioKey, selectedAudioKey } from '../src/audioLanguage.ts';
import { configuredAudioProviders, checkEmbeddedAudio } from '../src/providers/audio.ts';
import { streamingProvider } from '../src/providers/embedded.ts';

test('language codes normalize ISO aliases, regions and additional dynamic languages', () => {
  for (const [input, expected] of [['eng','en'],['Hindi','hi'],['hin_IN','hi-IN'],['mal','ml'],['ben','bn'],['fre','fr'],['por_BR','pt-BR'],['pa','pa'],['fil','fil']]) assert.equal(normalizeLanguage(input),expected);
  assert.equal(normalizeLanguage('und'),'');
  assert.equal(normalizeLanguage('not a language'),'');
  assert.equal(languageName('mal'),'Malayalam');
});

test('native audio identity preserves commentary and variants of the same language', () => {
  const tracks=[{id:'main',language:'eng',label:'English'},{id:'commentary',language:'en',label:'Commentary'},{language:'hin',label:'Hindi'}];
  assert.equal(new Set(tracks.map(audioKey)).size,3);
  assert.equal(selectedAudioKey(tracks[1],tracks),audioKey(tracks[1],1));
  assert.equal(selectedAudioKey(tracks[2],tracks),audioKey(tracks[2],2));
  assert.equal(selectedAudioKey(null,tracks),'');
});

test('real configured embed adapters never invent audio tracks or commands', async () => {
  assert.equal(streamingProvider.id,'vidsrc');
  const selection={tmdbId:1396,kind:'tv',season:2,episode:3,startAt:219};
  for (const adapter of configuredAudioProviders) {
    assert.equal(adapter.capabilities.audioTracks,false);
    assert.equal(adapter.capabilities.selectAudio,false);
    assert.equal((await adapter.inspectAudio(selection)).detection,'unsupported');
    assert.match(adapter.provider.url(selection),/1396\/2\/3/);
    assert.equal(new URL(adapter.provider.url(selection)).searchParams.get('startAt'),'219');
    assert.ok(!new URL(adapter.provider.url(selection)).searchParams.has('audio'));
  }
  const result=await checkEmbeddedAudio(selection,'Hindi');
  assert.equal(result.language,'hi');
  assert.equal(result.status,'unknown');
  assert.equal(result.providers.length,2);
  assert.ok(result.providers.every(p=>p.detection==='unsupported'));
  assert.ok(!result.message.includes('Selected audio language is unavailable from the current sources.'));
});

test('invalid episodes and cancellation never appear as confirmed missing dubs', async () => {
  const result=await checkEmbeddedAudio({tmdbId:1396,kind:'tv',season:1,episode:0},'ta');
  assert.equal(result.status,'error');
  assert.ok(result.providers.every(p=>p.detection==='error'));
  const controller=new AbortController();controller.abort();
  await assert.rejects(checkEmbeddedAudio({tmdbId:278,kind:'movie',season:1,episode:1},'hi',controller.signal),/cancelled/);
});
