import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandMark } from './Brand';
import { Api } from './api';
import type { Movie, Season } from './catalog';
import EmbedSurface from './EmbedSurface';
import { readPlayerEvent, streamingProvider as provider, vidlink } from './providers/embedded';

import { NavigationBar } from 'expo-navigation-bar';
import { useLandscape } from './useLandscape';
import PlayerDetails, { PlayerHeader } from './PlayerDetails';

type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; event?: string };
type Props = {
  api: Api; playback: Playback; progress?: Progress; onProgress: (p: Progress) => void; onClose: () => void;
  onSelectEpisode: (playback: Playback) => void; mini: boolean; onMini: () => void;
  saved: boolean; onToggleSaved: (movie: Movie) => void; onInfo: (movie: Movie) => void; onSelectTitle: (movie: Movie) => void;
};

export default function EmbeddedWatch({ api, playback, progress, onProgress, onClose, onSelectEpisode, mini, onMini, saved, onToggleSaved, onInfo, onSelectTitle }: Props) {
  const landscape = useLandscape(!mini);
  const [movie, setMovie] = useState(playback.movie);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [season, setSeason] = useState(playback.season);
  const [episode, setEpisode] = useState(playback.episode);
  const [activeProvider, setActiveProvider] = useState(provider);
  const [fallbackTried, setFallbackTried] = useState(false);
  const [busy, setBusy] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [episodeError, setEpisodeError] = useState('');
  const [retry, setRetry] = useState(0);
  const loadedUrl = useRef('');
  const lastRecorded = useRef(-1);
  const latest = useRef(onProgress);
  const resume = useRef(progress);
  const initialResume = progress?.season === playback.season && progress.episode === playback.episode ? progress.seconds : 0;
  const [startAt, setStartAt] = useState(initialResume);
  const [audioNotice, setAudioNotice] = useState(false);
  const audioNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { latest.current = onProgress; }, [onProgress]);
  useEffect(() => () => { if (audioNoticeTimer.current) clearTimeout(audioNoticeTimer.current); }, []);

  useEffect(() => {
    const c = new AbortController(); setBusy(true); setError(''); setEpisodeError('');
    api.detail(playback.movie.id, c.signal).then(async detail => {
      if (c.signal.aborted) return;
      if (!detail.tmdbId) throw new Error('This title has no verified TMDB ID. Choose another title.');
      if (detail.tmdbType && detail.tmdbType !== (detail.series ? 'tv' : 'movie')) throw new Error('This title has inconsistent TMDB metadata.');
      setMovie(detail);
      if (detail.series) {
        try {
          const list = await api.episodes(detail.id, c.signal);
          if (c.signal.aborted) return;
          setSeasons(list);
          const selected = list.find(item => Number(item.seasonNumber) === playback.season);
          const foundEpisode = selected?.episodes.some(item => Number(item.episodeNumber) === playback.episode);
          if (list.length && (!selected || !foundEpisode)) {
            const nextSeason = selected || list[0]; const firstEpisode = Number(nextSeason.episodes[0]?.episodeNumber || 1);
            setSeason(Number(nextSeason.seasonNumber)); setEpisode(firstEpisode);
            setStartAt(0);
          }
          if (!list.length || !list.some(item => item.episodes.length)) setEpisodeError('Episode listings are unavailable for this title.');
        } catch (e) { if (!c.signal.aborted) setEpisodeError(e instanceof Error ? e.message : 'Episode listings are unavailable.'); }
      } else setSeasons([]);
    }).catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Could not prepare this title.'); })
      .finally(() => { if (!c.signal.aborted) setBusy(false); });
    return () => c.abort();
  }, [api, playback.movie.id, playback.season, playback.episode, retry]);

  const selection = useMemo(() => ({ tmdbId: movie.tmdbId || 0, kind: movie.series ? 'tv' as const : 'movie' as const, season, episode, startAt }), [movie.tmdbId, movie.series, season, episode, startAt]);
  const url = useMemo(() => selection.tmdbId ? activeProvider.url(selection) : '', [selection, activeProvider]);
  useEffect(() => { loadedUrl.current = ''; lastRecorded.current = -1; setLoading(true); setFallbackTried(false); setActiveProvider(provider); }, [playback.movie.id, playback.season, playback.episode, retry]);
  useEffect(() => {
    if (!url || busy || error || loadedUrl.current === url) return;
    const timer = setTimeout(() => {
      if (loadedUrl.current === url) return;
      if (activeProvider.id === 'vidsrc' && !fallbackTried) { setFallbackTried(true); setActiveProvider(vidlink); }
      else { setError('The player could not load. Check your connection, then retry.'); setLoading(false); }
    }, 30000);
    return () => clearTimeout(timer);
  }, [url, busy, retry, error, fallbackTried, activeProvider]);

  const receive = useCallback((raw: string) => {
    const event = readPlayerEvent(raw, selection);
    if (!event) return;
    if (Math.abs(event.seconds - lastRecorded.current) >= 5 || event.event === 'pause' || event.event === 'ended') {
      lastRecorded.current = event.seconds;
      const next = { movie, season, episode, seconds: event.seconds, event: event.event };
      resume.current = next; latest.current(next);
    }
  }, [selection, movie, season, episode]);

  function choose(s: number, e: number) {
    setStartAt(resume.current?.season === s && resume.current?.episode === e ? resume.current.seconds : 0);
    setSeason(s); setEpisode(e); setError(''); setEpisodeError('');
    onSelectEpisode({ movie, season: s, episode: e });
  }
  function retryPlayer() { setError(''); setLoading(true); setRetry(n => n + 1); }
  function showAudioNotice() {
    setAudioNotice(true);
    if (audioNoticeTimer.current) clearTimeout(audioNoticeTimer.current);
    audioNoticeTimer.current = setTimeout(() => setAudioNotice(false), 2200);
  }

  return <SafeAreaView edges={mini || landscape ? [] : ['top']} style={styles.screen}>
    <StatusBar hidden={landscape}/><NavigationBar hidden={landscape} style="light"/>
    {!mini && !landscape && <PlayerHeader onClose={onClose}/>}
    <View style={[styles.player, mini && styles.miniPlayer, landscape && styles.fullscreenPlayer]}>
      {landscape && !mini && <Pressable accessibilityRole="button" accessibilityLabel="Audio language" onPress={showAudioNotice} style={styles.fullscreenAudioButton}><Ionicons name="volume-high-outline" size={17} color="#FFF"/><Text style={styles.audioButtonText}>Audio</Text></Pressable>}
      {!busy && !error && !!url && <EmbedSurface key={`${url}:${retry}`} url={url} provider={activeProvider}
        onLoaded={() => { loadedUrl.current = url; setLoading(false); }}
        onFailure={message => {
          if (!fallbackTried && activeProvider.id === 'vidsrc') { setFallbackTried(true); setActiveProvider(vidlink); loadedUrl.current = ''; setLoading(true); }
          else { setError(message); setLoading(false); }
        }} onMessage={receive}/>}
      {(busy || loading) && !error && <View pointerEvents="none" style={styles.brandOverlay}><BrandMark size={mini ? 36 : 54}/></View>}
      {!!error && <View accessibilityRole="alert" style={styles.errorOverlay}><Ionicons name="alert-circle-outline" size={24} color="#35E8A5"/><Text style={styles.body}>{error}</Text><Pressable accessibilityRole="button" style={styles.retryButton} onPress={retryPlayer}><Text style={styles.retryText}>Retry player</Text></Pressable></View>}
      {audioNotice && !mini && <View pointerEvents="none" style={styles.audioNotice}><Text style={styles.audioNoticeText}>Audio language options unavailable</Text></View>}
    </View>
    {!mini && !landscape && <PlayerDetails key={movie.id} api={api} movie={movie} seasons={seasons} season={season} episode={episode} episodeError={episodeError} saved={saved} onToggleSaved={onToggleSaved} onInfo={onInfo} onSelectTitle={onSelectTitle} onSelectEpisode={choose} onAudio={showAudioNotice} audioLabel="Audio language" onMini={onMini}/>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#101010' },
  player: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden', flexShrink: 0 },
  miniPlayer: { flex: 1, width: '100%', height: '100%', aspectRatio: undefined },
  fullscreenPlayer: { flex: 1, width: '100%', height: '100%', aspectRatio: undefined },
  fullscreenAudioButton: { position: 'absolute', zIndex: 3, top: 10, left: 10, minHeight: 34, paddingHorizontal: 9, borderRadius: 8, backgroundColor: '#0009', flexDirection: 'row', alignItems: 'center', gap: 5 }, audioButtonText: { color: '#FFF', fontSize: 10, fontWeight: '600' },
  audioNotice: { position: 'absolute', zIndex: 4, bottom: 45, left: 12, right: 12, alignItems: 'center' }, audioNoticeText: { color: '#FFF', backgroundColor: '#252525F0', overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, fontSize: 12, textAlign: 'center' },
  brandOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }, errorOverlay: { ...StyleSheet.absoluteFill, padding: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101010', gap: 9 }, body: { color: '#AAA', fontSize: 12, lineHeight: 18, textAlign: 'center' }, retryButton: { backgroundColor: '#35E8A5', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 24 }, retryText: { color: '#101010', fontWeight: '700' },
});
