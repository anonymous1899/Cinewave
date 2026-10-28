import { vidsrc, vidlink, type EmbedSelection, type EmbeddedProvider } from './embedded.ts';
import { normalizeLanguage } from '../audioLanguage.ts';

export type AudioInspection = { providerId: string; name: string; detection: 'unsupported' | 'error'; message: string };
export type AudioProviderAdapter = {
  provider: EmbeddedProvider;
  capabilities: { audioTracks: false; selectAudio: false; externalSeek: false; listSubtitles: false; resumeParameter: true };
  inspectAudio: (selection: EmbedSelection, signal?: AbortSignal) => Promise<AudioInspection>;
};
// Explicitly reflect the published embed contracts. Do not inspect cross-origin media,
// infer tracks from metadata languages, or send undocumented player commands.
function embeddedAudio(provider: EmbeddedProvider): AudioProviderAdapter {
  return {
    provider,
    capabilities: { audioTracks: false, selectAudio: false, externalSeek: false, listSubtitles: false, resumeParameter: true },
    async inspectAudio(selection, signal) {
      if (signal?.aborted) throw new Error('Audio check cancelled.');
      provider.url(selection); // Validate movie/episode identity without loading another video.
      return { providerId: provider.id, name: provider.name, detection: 'unsupported', message: 'The documented embed API does not expose audio-track listing or selection. Use its own audio settings if available.' };
    },
  };
}
export const configuredAudioProviders = [embeddedAudio(vidsrc), embeddedAudio(vidlink)];
export type AudioCheck = { language: string; status: 'unknown' | 'error'; providers: AudioInspection[]; message: string };

// These adapters have no observable track metadata to cache or poll. This is a local
// capability check, only on demand, and never loads or switches a second player.
export async function checkEmbeddedAudio(selection: EmbedSelection, requested: string, signal?: AbortSignal): Promise<AudioCheck> {
  const language = requested ? normalizeLanguage(requested) : '';
  if (requested && !language) throw new Error('Enter a language name or ISO language code, such as Hindi or hi.');
  const providers = await Promise.all(configuredAudioProviders.map(async adapter => {
    try { return await adapter.inspectAudio(selection, signal); }
    catch { return { providerId: adapter.provider.id, name: adapter.provider.name, detection: 'error' as const, message: 'This source could not be checked. Playback was not changed.' }; }
  }));
  if (signal?.aborted) throw new Error('Audio check cancelled.');
  const error = providers.some(provider => provider.detection === 'error');
  return { language, status: error ? 'error' : 'unknown', providers,
    message: error ? 'Audio language check failed. Your current playback has not changed.' : 'Audio language options unavailable. Current sources do not expose track information to Cinewave; this does not mean a dubbed version does not exist.' };
}
