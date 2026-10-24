import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandMark } from './Brand';
import { Api } from './api';
import type { Movie, Season } from './catalog';
import EmbedSurface from './EmbedSurface';
import { readPlayerEvent, streamingProvider as provider, vidlink } from './providers/embedded';
import { colors as C } from './theme';
import { NavigationBar } from 'expo-navigation-bar';
import { useLandscape } from './useLandscape';

type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; event?: string };
type Props = {
  api: Api; playback: Playback; progress?: Progress; onProgress: (p: Progress) => void; onClose: () => void;
  onSelectEpisode: (playback: Playback) => void; mini: boolean; onMini: () => void;
};

export default function EmbeddedWatch({ api, playback, progress, onProgress, onClose, onSelectEpisode, mini, onMini }: Props) {
  const landscape = useLandscape(!mini);
  const [movie, setMovie] = useState(playback.movie);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [season, setSeason] = useState(playback.season);
  const [episode, setEpisode] = useState(playback.episode);
  const [seasonInput, setSeasonInput] = useState(String(playback.season));
  const [episodeInput, setEpisodeInput] = useState(String(playback.episode));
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
            setSeasonInput(String(nextSeason.seasonNumber)); setEpisodeInput(String(firstEpisode)); setStartAt(0);
          }
          if (!list.length || !list.some(item => item.episodes.length)) setEpisodeError('Episode listings are unavailable. You can enter season and episode numbers below.');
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
    setSeason(s); setEpisode(e); setSeasonInput(String(s)); setEpisodeInput(String(e)); setError(''); setEpisodeError('');
    onSelectEpisode({ movie, season: s, episode: e });
  }
  function retryPlayer() { setError(''); setLoading(true); setRetry(n => n + 1); }
  function showAudioNotice() {
    setAudioNotice(true);
    if (audioNoticeTimer.current) clearTimeout(audioNoticeTimer.current);
    audioNoticeTimer.current = setTimeout(() => setAudioNotice(false), 2200);
  }

  return <SafeAreaView edges={mini || landscape ? [] : undefined} style={[styles.screen, mini && styles.miniScreen]}><StatusBar hidden={landscape}/><NavigationBar hidden={landscape} style="light"/>
    {!mini && !landscape && <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={onClose} style={styles.iconButton}><Ionicons name="arrow-back" size={22} color={C.text}/></Pressable>
      <Text numberOfLines={1} style={styles.headerTitle}>{movie.title}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Audio language" onPress={showAudioNotice} style={styles.audioButton}><Ionicons name="volume-high-outline" size={17} color={C.text}/><Text style={styles.audioButtonText}>Audio</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Minimize player" onPress={onMini} style={styles.iconButton}><Ionicons name="chevron-down" size={22} color={C.text}/></Pressable>
    </View>}
    <View style={[styles.player, mini && styles.miniPlayer, landscape && styles.fullscreenPlayer]}>
      {landscape && !mini && <Pressable accessibilityRole="button" accessibilityLabel="Audio language" onPress={showAudioNotice} style={styles.fullscreenAudioButton}><Ionicons name="volume-high-outline" size={17} color={C.text}/><Text style={styles.audioButtonText}>Audio</Text></Pressable>}
      {!busy && !error && !!url && <EmbedSurface key={`${url}:${retry}`} url={url} provider={activeProvider}
        onLoaded={() => { loadedUrl.current = url; setLoading(false); }}
        onFailure={message => {
          if (!fallbackTried && activeProvider.id === 'vidsrc') { setFallbackTried(true); setActiveProvider(vidlink); loadedUrl.current = ''; setLoading(true); }
          else { setError(message); setLoading(false); }
        }} onMessage={receive} />}
      {(busy || loading) && !error && <View pointerEvents="none" style={styles.brandOverlay}><BrandMark size={mini ? 40 : 72}/></View>}
      {!!error && <View accessibilityRole="alert" style={styles.errorOverlay}><Ionicons name="alert-circle-outline" size={28} color={C.accent}/><Text style={styles.body}>{error}</Text><Pressable accessibilityRole="button" style={styles.retryButton} onPress={retryPlayer}><Text style={styles.retryText}>Retry player</Text></Pressable></View>}
      {audioNotice && !mini && <View pointerEvents="none" style={styles.audioNotice}><Text style={styles.audioNoticeText}>Audio language options unavailable</Text></View>}
    </View>
    {!mini && !landscape && movie.series && <ScrollView style={styles.details} contentContainerStyle={styles.detailsContent}>
      <Text style={styles.kicker}>SEASON {season} · EPISODE {episode}</Text>
      {!!episodeError && <Text style={styles.body}>{episodeError}</Text>}
      {!!seasons.length && <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>{seasons.map(item => <Pressable key={item.seasonNumber} accessibilityRole="button" accessibilityState={{ selected: Number(item.seasonNumber) === season }} style={[styles.chip, Number(item.seasonNumber) === season && styles.selected]} onPress={() => choose(Number(item.seasonNumber), Number(item.episodes[0]?.episodeNumber || 1))}><Text style={{ color: Number(item.seasonNumber) === season ? C.bg : C.text }}>Season {item.seasonNumber}</Text></Pressable>)}</ScrollView>
        {!!seasons.find(item => Number(item.seasonNumber) === season)?.episodes.length
          ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.choices}>{seasons.find(item => Number(item.seasonNumber) === season)?.episodes.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: Number(item.episodeNumber) === episode }} accessibilityLabel={`Play episode ${item.episodeNumber}: ${item.title}`} style={[styles.chip, Number(item.episodeNumber) === episode && styles.selected]} onPress={() => choose(season, Number(item.episodeNumber))}><Text numberOfLines={1} style={{ color: Number(item.episodeNumber) === episode ? C.bg : C.text }}>{item.episodeNumber}. {item.title}</Text></Pressable>)}</ScrollView>
          : <Text style={styles.body}>Episodes are unavailable for this season.</Text>}
      </>}
      {!seasons.length && <View style={styles.fallbackFields}><TextInput accessibilityLabel="Season number" keyboardType="number-pad" placeholder="Season" placeholderTextColor={C.muted} value={seasonInput} onChangeText={setSeasonInput} style={styles.input}/><TextInput accessibilityLabel="Episode number" keyboardType="number-pad" placeholder="Episode" placeholderTextColor={C.muted} value={episodeInput} onChangeText={setEpisodeInput} style={styles.input}/><Pressable accessibilityRole="button" style={styles.retryButton} onPress={() => { const s = Number(seasonInput), e = Number(episodeInput); if (Number.isSafeInteger(s) && s > 0 && Number.isSafeInteger(e) && e > 0) choose(s,e); else setEpisodeError('Enter positive whole season and episode numbers.'); }}><Text style={styles.retryText}>Play episode</Text></Pressable></View>}
    </ScrollView>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg }, miniScreen: { backgroundColor: '#000' },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 }, iconButton: { minWidth: 40, height: 40, alignItems: 'center', justifyContent: 'center' }, headerTitle: { flex: 1, color: C.text, fontWeight: '700', fontSize: 15 },
  audioButton: { minHeight: 36, paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#FFFFFF12', flexDirection: 'row', alignItems: 'center', gap: 5 }, fullscreenAudioButton: { position: 'absolute', zIndex: 3, top: 12, left: 12, minHeight: 34, paddingHorizontal: 9, borderRadius: 10, backgroundColor: '#100D16CC', flexDirection: 'row', alignItems: 'center', gap: 5 }, audioButtonText: { color: C.text, fontSize: 10, fontWeight: '600' }, audioNotice: { position: 'absolute', zIndex: 4, bottom: 16, left: 12, right: 12, alignItems: 'center' }, audioNoticeText: { color: C.text, backgroundColor: '#211A2BEE', overflow: 'hidden', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, fontSize: 12, textAlign: 'center' },
  player: { flex: 1, width: '100%', minHeight: 240, backgroundColor: '#000', borderBottomWidth: 2, borderBottomColor: C.line }, miniPlayer: { flex: 1, width: '100%', aspectRatio: undefined, minHeight: undefined, maxHeight: undefined, borderBottomWidth: 0 }, fullscreenPlayer: { flex: 1, position: 'relative', width: '100%', height: undefined, aspectRatio: undefined, minHeight: undefined, maxHeight: undefined, borderBottomWidth: 0 },
  brandOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' }, errorOverlay: { ...StyleSheet.absoluteFill, padding: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, gap: 12 }, body: { color: C.muted, fontSize: 13, lineHeight: 20, textAlign: 'center' }, retryButton: { backgroundColor: C.accent, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 24 }, retryText: { color: C.bg, fontWeight: '700' },
  details: { flexGrow: 0, maxHeight: 230 }, detailsContent: { padding: 16, gap: 10, paddingBottom: 24 }, kicker: { color: C.accent, fontSize: 10, letterSpacing: 1.6, fontWeight: '700' }, choices: { gap: 8, paddingVertical: 4 }, chip: { paddingHorizontal: 15, paddingVertical: 12, borderWidth: 1, borderColor: C.line, borderRadius: 22, maxWidth: 250 }, selected: { backgroundColor: C.accent, borderColor: C.accent }, fallbackFields: { flexDirection: 'row', gap: 8, alignItems: 'center' }, input: { minWidth: 72, flex: 1, color: C.text, borderColor: C.line, borderWidth: 1, padding: 12, borderRadius: 10 },
});
