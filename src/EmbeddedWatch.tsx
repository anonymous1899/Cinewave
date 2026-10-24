import { Image, ArtworkBackend } from './ArtworkImage';
import * as ScreenOrientation from 'expo-screen-orientation';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Share, StatusBar, Platform, useWindowDimensions, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BrandMark } from './Brand';
import { Api } from './api';
import type { Movie, Season } from './catalog';
import EmbedSurface from './EmbedSurface';
import { readPlayerEvent, streamingProvider as provider, vidlink } from './providers/embedded';
import CastMember from './CastMember';
import { colors as C } from './theme';

type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; event?: string };
export default function EmbeddedWatch({ api, playback, progress, onProgress, onClose, onSelect, saved, onToggleSaved }: { api: Api; playback: Playback; progress?: Progress; onProgress: (p: Progress) => void; onClose: () => void; onSelect: (movie: Movie) => void; saved: boolean; onToggleSaved: (movie: Movie) => void }) {
  const { width, height } = useWindowDimensions();
  const landscape = Platform.OS !== 'web' && width > height;
  const [rotating, setRotating] = useState(false);
  const previousLock = useRef<ScreenOrientation.OrientationLock | null>(null);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let mounted = true;
    ScreenOrientation.getOrientationLockAsync().then(lock => { if (mounted) previousLock.current = lock; }).catch(() => {});
    return () => { mounted = false; if (previousLock.current !== null) ScreenOrientation.lockAsync(previousLock.current).catch(() => {}); };
  }, []);
  async function rotate() {
    if (rotating) return;
    setRotating(true);
    try {
      if (previousLock.current === null) previousLock.current = await ScreenOrientation.getOrientationLockAsync();
      await ScreenOrientation.lockAsync(landscape ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE);
    } catch { Alert.alert('Rotation unavailable', 'Use the fullscreen control in the video, then turn your device sideways.'); }
    finally { setRotating(false); }
  }
  const [movie, setMovie] = useState(playback.movie); const [seasons, setSeasons] = useState<Season[]>([]);
  const [season, setSeason] = useState(playback.season); const [episode, setEpisode] = useState(playback.episode);
  const [seasonInput, setSeasonInput] = useState(String(playback.season)); const [episodeInput, setEpisodeInput] = useState(String(playback.episode));
  const [activeProvider, setActiveProvider] = useState(provider); const [fallbackTried, setFallbackTried] = useState(false);
  const [busy, setBusy] = useState(true); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  const [cast, setCast] = useState<Movie['cast']>([]);
  const [related, setRelated] = useState<Movie[]>([]);
  const [extra, setExtra] = useState<Movie[]>([]);
  useEffect(() => { const c = new AbortController(); api.home('rankings', c.signal).then(shelves => { if (!c.signal.aborted) setExtra(shelves.flatMap(s => s.items)); }).catch(() => {}); return () => c.abort(); }, [api]);
  const more = [...new Map(extra.filter(item => item.id !== movie.id && !related.some(r => r.id === item.id)).map(item => [item.id, item])).values()].slice(0, 12);
  const [relatedError, setRelatedError] = useState(false);
  const [relatedLoading, setRelatedLoading] = useState(true);
  const [relatedRetry, setRelatedRetry] = useState(0);
  useEffect(() => {
    const c = new AbortController(); setRelatedLoading(true); setRelatedError(false);
    (async () => {
      let titles: Movie[] = [];
      try { titles = await api.recommendations(playback.movie.id, c.signal); } catch { if (c.signal.aborted) return; }
      if (!titles.length) titles = (await api.home(playback.movie.series ? 'western' : 'home', c.signal)).flatMap(shelf => shelf.items);
      if (!c.signal.aborted) setRelated([...new Map(titles.filter(item => item.id !== playback.movie.id).map(item => [item.id, item])).values()].slice(0, 16));
    })().catch(() => { if (!c.signal.aborted) setRelatedError(true); }).finally(() => { if (!c.signal.aborted) setRelatedLoading(false); });
    return () => c.abort();
  }, [api, playback.movie.id, playback.movie.series, relatedRetry]);
  const [castError, setCastError] = useState(false); const [castRetry, setCastRetry] = useState(0);
  const [episodeError, setEpisodeError] = useState(''); const [retry, setRetry] = useState(0);
  useEffect(() => { const c = new AbortController(); setCastError(false); api.credits(playback.movie.id, c.signal).then(setCast).catch(() => { if (!c.signal.aborted) setCastError(true); }); return () => c.abort(); }, [api, playback.movie.id, retry, castRetry]);
  const lastRecorded = useRef(-1); const latest = useRef(onProgress); useEffect(() => { latest.current = onProgress; }, [onProgress]);
  const resume = useRef(progress);
  const [startAt, setStartAt] = useState(progress?.seconds || 0);
  useEffect(() => {
    const c = new AbortController(); setBusy(true); setError(''); setEpisodeError('');
    api.detail(playback.movie.id, c.signal).then(async detail => {
      if (c.signal.aborted) return;
      if (!detail.tmdbId) throw new Error('This title has no verified TMDB ID. Please choose another title.');
      if (detail.tmdbType && detail.tmdbType !== (detail.series ? 'tv' : 'movie')) throw new Error('This title has inconsistent TMDB metadata.');
      setMovie(detail); setBusy(false);
      if (detail.series) {
        try { const list = await api.episodes(detail.id, c.signal); if (!c.signal.aborted) { setSeasons(list); const selected = list.find(item => item.seasonNumber === season); if (list.length && (!selected || !selected.episodes.some(item => Number(item.episodeNumber) === episode))) { const nextSeason = selected || list[0]; const firstEpisode = Number(nextSeason.episodes[0]?.episodeNumber || 1); setSeason(nextSeason.seasonNumber); setEpisode(firstEpisode); setSeasonInput(String(nextSeason.seasonNumber)); setEpisodeInput(String(firstEpisode)); setStartAt(0); } if (!list.length || !list.some(item => item.episodes.length)) setEpisodeError('Episode listings are unavailable. Enter a season and episode below.'); } }
        catch (e) { if (!c.signal.aborted) setEpisodeError(e instanceof Error ? e.message : 'Episode listings are unavailable.'); }
      }
    }).catch(e => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Could not prepare this title.'); })
      .finally(() => { if (!c.signal.aborted) setBusy(false); });
    return () => c.abort();
  }, [api, playback.movie.id, retry]);
  const [loadedUrl, setLoadedUrl] = useState('');
  const selection = useMemo(() => ({ tmdbId: movie.tmdbId || 0, kind: movie.series ? 'tv' as const : 'movie' as const, season, episode,
    startAt }), [movie.tmdbId, movie.series, season, episode, startAt]);
  const url = useMemo(() => selection.tmdbId ? activeProvider.url(selection) : '', [selection, activeProvider]);
  useEffect(() => { setLoading(true); lastRecorded.current = -1; }, [url, busy, retry]);
  useEffect(() => { if (!url || busy || error || !loading) return; const timer = setTimeout(() => { if (!fallbackTried && activeProvider.id === 'vidsrc') { setFallbackTried(true); setActiveProvider(vidlink); setLoadedUrl(''); } else { setError('The embedded player took too long to load. Check your connection and retry.'); setLoading(false); } }, 25000); return () => clearTimeout(timer); }, [url, busy, retry, error, loading, fallbackTried, activeProvider]);
  // A document load is separate from video availability. The provider handles its internal stream errors.
  useEffect(() => { if (loadedUrl === url) setLoading(false); }, [loadedUrl, url]);
  const receive = useCallback((raw: string) => {
    const event = readPlayerEvent(raw, selection);
    if (!event) return;
    if (Math.abs(event.seconds - lastRecorded.current) >= 5 || event.event === 'pause' || event.event === 'ended') {
      lastRecorded.current = event.seconds;
      const next = { movie, season, episode, seconds: event.seconds, event: event.event }; resume.current = next; latest.current(next);
    }
  }, [selection, movie, season, episode]);
  function choose(s: number, e: number) { setStartAt(resume.current?.season === s && resume.current?.episode === e ? resume.current.seconds : 0); setSeason(s); setEpisode(e); setSeasonInput(String(s)); setEpisodeInput(String(e)); setError(''); setEpisodeError(''); setLoadedUrl(''); }
  function retryPlayer() { setActiveProvider(provider); setFallbackTried(false); setStartAt(resume.current?.season === season && resume.current?.episode === episode ? resume.current.seconds : 0); setError(''); setLoadedUrl(''); setRetry(n => n + 1); }
  return <ArtworkBackend.Provider value={api.base}><SafeAreaView style={styles.screen}>{landscape && <StatusBar hidden/>}
    {!landscape && <View style={[styles.header, { padding: 6 }]}><Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={onClose} style={styles.close}><Ionicons name="arrow-back" size={23} color={C.text}/></Pressable><Text style={styles.kicker}>NOW SHOWING</Text></View>}
    <View style={[styles.player, landscape && { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: undefined, height: undefined, aspectRatio: undefined, maxHeight: undefined, borderBottomWidth: 0 }]}>
      {!busy && !error && !!url && <EmbedSurface key={`${url}:${retry}`} url={url} provider={activeProvider} onLoaded={() => { setLoadedUrl(url); setLoading(false); }} onFailure={message => { if (!fallbackTried && activeProvider.id === 'vidsrc') { setFallbackTried(true); setActiveProvider(vidlink); setLoadedUrl(''); } else { setError(message); setLoading(false); } }} onMessage={receive} />}
      {(busy || loading) && !error && <View pointerEvents="none" style={styles.overlay}><BrandMark size={72}/></View>}
      {!!error && <View accessibilityRole="alert" style={styles.overlay}><Ionicons name="alert-circle-outline" size={28} color={C.accent} /><Text style={styles.body}>{error}</Text><Pressable accessibilityRole="button" style={styles.button} onPress={retryPlayer}><Text style={styles.buttonText}>Retry player</Text></Pressable></View>}
      {Platform.OS !== 'web' && <Pressable accessibilityRole="button" accessibilityLabel={landscape ? 'Exit fullscreen' : 'Fullscreen'} disabled={rotating} onPress={rotate} style={{ position: 'absolute', right: 12, bottom: 12, padding: 10, borderRadius: 12, backgroundColor: '#000B' }}><Ionicons name={landscape ? 'contract-outline' : 'expand-outline'} size={24} color="#fff"/></Pressable>}
    </View>
    <ScrollView style={{ flex: 1, display: landscape ? 'none' : 'flex' }} contentContainerStyle={{ padding: 20, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 8 }}>
        {!!movie.poster && <Image source={{ uri: movie.poster }} style={{ width: 74, height: 110, borderRadius: 14 }} />}
        <View style={{ flex: 1, justifyContent: 'center', gap: 9 }}><Text style={{ color: C.text, fontSize: 24, fontWeight: '800' }}>{movie.title}</Text><Text style={{ color: C.accent, fontSize: 12 }}>{[movie.year, movie.runtime, movie.score ? `\u2605 ${movie.score}` : '', movie.series ? 'Series' : 'Film'].filter(Boolean).join('  \u00b7  ')}</Text></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}><Pressable accessibilityRole="button" onPress={() => onToggleSaved(movie)} style={styles.chip}><Text style={{ color: C.text }}>{saved ? '\u2713 In My List' : '+ Add to list'}</Text></Pressable><Pressable accessibilityRole="button" onPress={() => Share.share({ message: `${movie.title} \u2014 https://www.themoviedb.org/${movie.series ? 'tv' : 'movie'}/${movie.tmdbId}` }).catch(() => {})} style={styles.chip}><Text style={{ color: C.text }}>Share</Text></Pressable></View>
      {movie.series && <><Text style={styles.kicker}>SEASON {season} \u00b7 EPISODE {episode}</Text>
        {!!episodeError && <Text style={styles.body}>{episodeError}</Text>}
        {!!seasons.length && <><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{seasons.map(s => <Pressable key={s.seasonNumber} accessibilityRole="button" style={[styles.chip, s.seasonNumber === season && styles.selected]} onPress={() => choose(s.seasonNumber, Number(s.episodes[0]?.episodeNumber || 1))}><Text style={{ color: s.seasonNumber === season ? C.bg : C.text }}>Season {s.seasonNumber}</Text></Pressable>)}</ScrollView>{!!seasons.find(s => s.seasonNumber === season)?.episodes.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{seasons.find(s => s.seasonNumber === season)?.episodes.map(e => <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`Play episode ${e.episodeNumber}: ${e.title}`} style={[styles.chip, Number(e.episodeNumber) === episode && styles.selected]} onPress={() => choose(season, Number(e.episodeNumber))}><Text numberOfLines={1} style={{ color: Number(e.episodeNumber) === episode ? C.bg : C.text }}>{e.episodeNumber}. {e.title}</Text></Pressable>)}</ScrollView> : <Text style={styles.body}>Episodes are unavailable for this season.</Text>}</>}
        {!seasons.length && <View style={{ gap: 8 }}><View style={{ flexDirection: 'row', gap: 8 }}><Text style={[styles.body,{flex:1}]}>Season number</Text><Text style={[styles.body,{flex:1}]}>Episode number</Text></View><View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><TextInput accessibilityLabel="Season number" keyboardType="number-pad" value={seasonInput} onChangeText={setSeasonInput} style={[styles.input,{flex:1}]} /><TextInput accessibilityLabel="Episode number" keyboardType="number-pad" value={episodeInput} onChangeText={setEpisodeInput} style={[styles.input,{flex:1}]} /><Pressable accessibilityRole="button" style={styles.button} onPress={() => { const s = Number(seasonInput), e = Number(episodeInput); if (Number.isSafeInteger(s) && s > 0 && Number.isSafeInteger(e) && e > 0) choose(s, e); else setEpisodeError('Enter positive whole season and episode numbers.'); }}><Text style={styles.buttonText}>Play episode</Text></Pressable></View></View>}
      </>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}><Text style={styles.sectionTitle}>The people on screen</Text>{castError && <Pressable accessibilityRole="button" onPress={() => setCastRetry(n => n + 1)}><Text style={{ color: C.accent, fontSize: 12 }}>Retry cast</Text></Pressable>}</View>
      {cast?.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 10 }}>{cast.map((person, i) => <View key={`${person.name}-${i}`} style={{ width: 106 }}><CastMember api={api} name={person.name} /><Text numberOfLines={2} style={{ color: C.text, fontSize: 12, fontWeight: '600' }}>{person.name}</Text><Text numberOfLines={2} style={{ color: C.muted, fontSize: 11, marginTop: 5 }}>{person.role}</Text></View>)}</ScrollView> : <Text style={styles.body}>{castError ? 'Cast details are temporarily unavailable.' : 'Cast details are not available for this title yet.'}</Text>}
      {!related.length && <View style={{ paddingVertical: 16, gap: 12 }}><Text style={styles.sectionTitle}>For you</Text><Text style={styles.body}>{relatedLoading ? 'Finding your next watch\u2026' : relatedError ? 'Recommendations could not load. Check your library connection.' : 'No recommendations are available yet.'}</Text>{!relatedLoading && <Pressable onPress={() => setRelatedRetry(n => n + 1)} accessibilityRole="button"><Text style={{ color: C.accent }}>Retry recommendations</Text></Pressable>}</View>}
      {!!related.length && <><Text style={styles.sectionTitle}>For you</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 12 }}>{related.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Watch ${item.title}`} onPress={() => onSelect(item)} style={{ width: 114 }}><Image source={{ uri: item.poster }} style={{ width: 114, height: 168, borderRadius: 16, backgroundColor: C.panel }} /><Text numberOfLines={2} style={{ color: C.text, fontSize: 12, fontWeight: '600', marginTop: 9 }}>{item.title}</Text><Text style={{ color: C.muted, fontSize: 11, marginTop: 5 }}>{item.year}</Text></Pressable>)}</ScrollView></>}
      {!!more.length && <><Text style={styles.sectionTitle}>More to explore</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 12 }}>{more.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Watch ${item.title}`} onPress={() => onSelect(item)} style={{ width: 114 }}><Image source={{ uri: item.poster }} style={{ width: 114, height: 168, borderRadius: 16, backgroundColor: C.panel }} /><Text numberOfLines={2} style={{ color: C.text, fontSize: 12, fontWeight: '600', marginTop: 9 }}>{item.title}</Text><Text style={{ color: C.muted, fontSize: 11, marginTop: 5 }}>{item.year}</Text></Pressable>)}</ScrollView></>}



    </ScrollView>
  </SafeAreaView></ArtworkBackend.Provider>;
}
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: C.bg }, header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 16 }, close: { padding: 10 }, kicker: { color: C.accent, fontSize: 9, letterSpacing: 1.4 }, title: { color: C.text, fontSize: 18, marginTop: 6 }, player: { width: '100%', aspectRatio: 16 / 9, maxHeight: 360, backgroundColor: '#000', borderBottomWidth: 2, borderBottomColor: C.line }, overlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', padding: 0, backgroundColor: C.bg, gap: 16 }, sectionTitle: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 10 }, body: { color: C.muted, fontSize: 12, lineHeight: 20 }, button: { padding: 13, backgroundColor: C.accent, borderRadius: 24 }, buttonText: { color: C.bg, fontWeight: '700' }, chip: { padding: 12, borderWidth: 1, borderColor: C.line, borderRadius: 20, maxWidth: 240 }, selected: { backgroundColor: C.accent }, input: { color: C.text, borderColor: C.line, borderWidth: 1, padding: 12, borderRadius: 10, width: 56 } });
