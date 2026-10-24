import Discover from './src/Discover';
import * as SystemUI from 'expo-system-ui';
import * as ScreenOrientation from 'expo-screen-orientation';
import { Image, ImageBackground, ArtworkBackend } from './src/ArtworkImage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Api } from './src/api';
import { BrandMark, BrandLoading } from './src/Brand';
import Home from './src/Home';
import Watch from './src/Watch';
import EmbeddedWatch from './src/EmbeddedWatch';
import { colors as C } from './src/theme';
import { type Movie, type Season } from './src/catalog';
import { backendConfiguration } from './src/backendConfig';

SystemUI.setBackgroundColorAsync('#151020').catch(() => {});
const STORE = 'cinewave:v1';
type Progress = { seconds: number; duration?: number; season: number; episode: number; movie: Movie; event?: string; lastWatchedAt?: string };
type HistoryEntry = Progress & { lastWatchedAt: string };
type Library = { saved: Movie[]; progress: Record<string, Progress>; history: HistoryEntry[] };
type Playback = { movie: Movie; season: number; episode: number };
const emptyLibrary: Library = { saved: [], progress: {}, history: [] };
type IconName = React.ComponentProps<typeof Ionicons>['name'];
function Icon({ name, size = 22, color = C.text }: { name: IconName; size?: number; color?: string }) { return <Ionicons name={name} size={size} color={color} />; }
function Button({ label, icon, onPress, secondary = false, disabled = false }: { label: string; icon?: IconName; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [s.button, secondary && s.secondary, { opacity: disabled ? .45 : pressed ? .7 : 1 }]}>{icon && <Icon name={icon} color={secondary ? C.text : C.bg} size={20} />}<Text style={[s.buttonText, secondary && { color: C.text }]}>{label}</Text></Pressable>;
}
function Empty({ icon = 'planet-outline', title, body, action, label = 'Try again' }: { icon?: IconName; title: string; body: string; action?: () => void; label?: string }) {
  return <View style={s.empty}><View style={s.emptyIcon}><Icon name={icon} size={34} color={C.accent} /></View><Text style={s.h2}>{title}</Text><Text style={s.emptyBody}>{body}</Text>{action && <Button label={label} onPress={action} secondary />}</View>;
}
function MiniPlayerChrome({ title, onRestore, onClose, mini, children }: { title: string; onRestore: () => void; onClose: () => void; mini: boolean; children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const boxWidth = Math.min(270, Math.max(190, width - 20));
  const baseLeft = Math.max(10, width - boxWidth - 12); const baseTop = Math.max(10, height - 198 - 84);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); const offsetRef = useRef(offset); const start = useRef(offset);
  const move = (next: { x: number; y: number }) => { offsetRef.current = next; setOffset(next); };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) => Math.abs(gesture.dx) > 3 || Math.abs(gesture.dy) > 3,
    onPanResponderGrant: () => { start.current = offsetRef.current; },
    onPanResponderMove: (_event, gesture) => move({
      x: Math.max(10 - baseLeft, Math.min(width - boxWidth - 10 - baseLeft, start.current.x + gesture.dx)),
      y: Math.max(10 - baseTop, Math.min(height - 198 - 84 - baseTop, start.current.y + gesture.dy)),
    }),
    onPanResponderRelease: () => { start.current = offsetRef.current; },
  }), [width, height, boxWidth, baseLeft, baseTop]);
  return <View pointerEvents={mini ? 'box-none' : 'auto'} style={mini ? [s.miniWindow, { left: baseLeft, top: baseTop, width: boxWidth, height: 198, transform: [{ translateX: offset.x }, { translateY: offset.y }] }] : StyleSheet.absoluteFill}>
    {mini && <View style={s.miniChrome}>
      <View accessibilityRole="adjustable" accessibilityLabel="Drag mini player" {...pan.panHandlers} style={s.miniHandle}><Icon name="reorder-three-outline" size={20} color={C.muted}/><Text numberOfLines={1} style={s.miniTitle}>{title}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Restore player" onPress={onRestore} style={s.miniAction}><Icon name="open-outline" size={18}/></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Close mini player" onPress={onClose} style={s.miniAction}><Icon name="close" size={19}/></Pressable>
    </View>}
    <View pointerEvents={mini ? 'box-none' : 'auto'} style={{ flex: 1, paddingTop: mini ? 34 : 0 }}>{children}</View>
  </View>;
}
function Poster({ movie, onPress, width = 132 }: { movie: Movie; onPress: () => void; width?: number }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`Open ${movie.title}`} onPress={onPress} style={{ width, marginRight: 14, marginBottom: 18 }}>
    <View style={[s.poster, { width, height: width * 1.48 }]}>{movie.poster ? <Image source={{ uri: movie.poster }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Icon name="film-outline" size={40} color={C.muted} />}{movie.score && movie.score !== 'N/A' && <View style={s.rating}><Icon name="star" size={10} color={C.accent} /><Text style={s.ratingText}>{movie.score}</Text></View>}</View>
    <Text numberOfLines={1} style={s.cardTitle}>{movie.title}</Text><Text style={s.meta}>{[movie.year !== 'N/A' ? movie.year : '', movie.series ? 'Series' : 'Movie'].filter(Boolean).join('  ·  ')}</Text>
  </Pressable>;
}
function Details({ api, initial, onClose, saved, toggle, play, progress, onSelect }: { onSelect: (movie: Movie) => void; api: Api; initial: Movie; onClose: () => void; saved: boolean; toggle: (m: Movie) => void; play: (p: Playback) => void; progress?: Progress }) {
  const [data, setData] = useState(initial); const [seasons, setSeasons] = useState<Season[]>([]); const [season, setSeason] = useState(1); const [busy, setBusy] = useState(true); const [error, setError] = useState(''); const [episodeError, setEpisodeError] = useState(''); const [reload, setReload] = useState(0);
  useEffect(() => { const c = new AbortController(); setBusy(true); setError(''); setEpisodeError(''); api.detail(initial.id, c.signal).then(async m => { if (c.signal.aborted) return; setData(m); if (m.series && m.provider !== 'watchmode') { try { const list = await api.episodes(m.id, c.signal); if (!c.signal.aborted) { setSeasons(list); setSeason(Number(list[0]?.seasonNumber || 1)); } } catch (e) { if (!c.signal.aborted) setEpisodeError(message(e)); } } }).catch(e => { if (!c.signal.aborted) setError(message(e)); }).finally(() => { if (!c.signal.aborted) setBusy(false); }); return () => c.abort(); }, [api, initial.id, reload]);
  const [related, setRelated] = useState<Movie[]>([]);
  useEffect(() => { const c = new AbortController(); if (initial.provider === 'watchmode') api.recommendations(initial.id, c.signal).then(setRelated).catch(() => {}); return () => c.abort(); }, [api, initial.id, initial.provider]);
  const selected = seasons.find(x => Number(x.seasonNumber) === season);
  return <SafeAreaView style={s.screen}><ScrollView contentContainerStyle={{ paddingBottom: 36 }}><View style={s.detailArt}><ImageBackground source={data.poster ? { uri: data.poster } : undefined} style={{ flex: 1 }}><LinearGradient colors={['#15102022', '#151020']} style={StyleSheet.absoluteFill} /><Pressable accessibilityLabel="Close details" onPress={onClose} style={s.close}><Icon name="arrow-back" /></Pressable></ImageBackground></View><View style={{ paddingHorizontal: 24, marginTop: -48 }}><Text style={s.eyebrow}>{data.series ? 'SERIES' : 'FEATURE FILM'}</Text><Text style={[s.heroTitle, { marginVertical: 12 }]}>{data.title}</Text><Text style={s.meta}>{[data.year, data.runtime, data.score && data.score !== 'N/A' ? `★ ${data.score}` : ''].filter(Boolean).join('   ·   ')}</Text>
      <View style={[s.actions, { marginVertical: 24 }]}><View style={{ flex: 1 }}><Button label={progress?.seconds ? 'Resume watching' : 'Watch now'} icon="play" disabled={busy || !!error || (data.series && !seasons.length && data.provider !== 'watchmode')} onPress={() => play({ movie: data, season: progress?.season || season, episode: progress?.episode || Number(selected?.episodes[0]?.episodeNumber || 1) })} /></View><Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Remove from My List' : 'Save to My List'} onPress={() => toggle(data)} style={s.saveButton}><Icon name={saved ? 'checkmark' : 'add'} color={saved ? C.accent : C.text} /></Pressable></View>
      {busy && <ActivityIndicator color={C.accent} />}{!!error && <Empty title="Could not load details" body={error} action={() => setReload(v => v + 1)} />}<>{data.provider === 'archive' && <View style={[s.panel, { marginBottom: 24 }]}><Text style={s.eyebrow}>FROM INTERNET ARCHIVE</Text><Text style={s.body}>Public video files play here. Availability and playback quality depend on the original upload.</Text><Text style={s.meta}>{data.rights || 'No rights statement supplied by the uploader.'}</Text><Button label="View original item" secondary onPress={() => Linking.openURL(data.itemUrl || 'https://archive.org/').catch(() => Alert.alert('Could not open browser'))} /></View>}</><Text style={s.h2}>The story</Text><Text style={s.body}>{data.description || (busy ? 'Loading the story…' : 'No synopsis is available for this title.')}</Text>
      {!!data.cast?.length && <><Text style={[s.h2, { marginTop: 24 }]}>Cast & characters</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 16 }}>{data.cast.map((c, i) => <View key={`${c.name}-${i}`} style={s.cast}>{c.avatar ? <Image source={{ uri: c.avatar }} style={s.castImage} /> : <View style={[s.castImage, s.center]}><Icon name="person-outline" color={C.muted} /></View>}<Text numberOfLines={2} style={s.cardTitle}>{c.name}</Text><Text numberOfLines={1} style={s.meta}>{c.role}</Text></View>)}</ScrollView></>}
      {data.series && data.provider !== 'watchmode' && <><Text style={[s.h2, { marginTop: 28 }]}>Episodes</Text>{episodeError ? <Empty title="Episodes unavailable" body={episodeError} action={() => setReload(v => v + 1)} /> : !busy && !seasons.length ? <Text style={s.body}>The backend returned no episodes for this series.</Text> : <><ScrollView horizontal contentContainerStyle={{ gap: 8, paddingVertical: 16 }}>{seasons.map(x => <Pressable key={x.seasonNumber} onPress={() => setSeason(Number(x.seasonNumber))} style={[s.chip, season === Number(x.seasonNumber) && s.chipActive]}><Text style={[s.chipText, season === Number(x.seasonNumber) && { color: C.bg }]}>Season {x.seasonNumber}</Text></Pressable>)}</ScrollView>{selected?.episodes.map(e => <Pressable accessibilityRole="button" key={e.id} onPress={() => play({ movie: data, season, episode: Number(e.episodeNumber) })} style={s.episode}><View style={s.episodeNumber}><Text style={{ color: C.accent, fontWeight: '700' }}>{e.episodeNumber}</Text></View><Text style={[s.cardTitle, { flex: 1 }]}>{e.title}</Text><Icon name="play-circle-outline" color={C.muted} /></Pressable>)}</>}</>}
      {!!related.length && <View style={{ marginTop: 28 }}><Text style={s.h2}>More like this</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingTop: 16 }}>{related.map(m => <Poster key={m.id} movie={m} onPress={() => onSelect(m)} />)}</ScrollView></View>}
    </View></ScrollView></SafeAreaView>;
}
function message(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }
export default function App() { return <SafeAreaProvider style={{ backgroundColor: C.bg }}><Main /></SafeAreaProvider>; }
function Main() {
  const { width, height } = useWindowDimensions(); const [loaded, setLoaded] = useState(false); const [base, setBase] = useState(''); const [settings, setSettings] = useState(false); const [tab, setTab] = useState('home'); const [library, setLibrary] = useState<Library>(emptyLibrary); const [detail, setDetail] = useState<Movie | null>(null); const [playback, setPlayback] = useState<Playback | null>(null); const [miniPlayer, setMiniPlayer] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'checking' | 'ready' | 'error'>('checking'); const [connectionError, setConnectionError] = useState(''); const [configurationError, setConfigurationError] = useState(''); const [connectionRetry, setConnectionRetry] = useState(0); const [canPersist, setCanPersist] = useState(false);
  const api = useMemo(() => base ? new Api(base) : null, [base]);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORE).then(raw => {
      if (!active) return;
      const stored = raw ? JSON.parse(raw) : null;
      const config = backendConfiguration(process.env.EXPO_PUBLIC_API_URL, stored?.base);
      setBase(config.url); setConfigurationError(config.error);
      if (Array.isArray(stored?.saved) && stored.progress && typeof stored.progress === 'object') setLibrary({ saved: stored.saved, progress: stored.progress, history: Array.isArray(stored.history) ? stored.history : [] });
      setCanPersist(true);
    }).catch(() => {
      if (!active) return;
      const config = backendConfiguration(process.env.EXPO_PUBLIC_API_URL);
      setBase(config.url); setConfigurationError(config.error);
      Alert.alert('Storage unavailable', 'Your saved library could not be loaded. Your existing saved data has not been overwritten.');
    }).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (!loaded || !canPersist || !base) return; AsyncStorage.setItem(STORE, JSON.stringify({ base, ...library })).catch(() => Alert.alert('Could not save', 'Check your device storage.')); }, [base, library, loaded, canPersist]);
  useEffect(() => {
    if (!loaded) return;
    if (!api) { setConnectionError(configurationError); setConnectionStatus('error'); return; }
    const controller = new AbortController(); setConnectionStatus('checking');
    api.checkConnection(controller.signal).then(() => { if (!controller.signal.aborted) { setConnectionError(''); setConnectionStatus('ready'); } }).catch(error => {
      if (!controller.signal.aborted) { setConnectionError(error instanceof Error && error.message.includes('service is not configured') ? error.message : 'Cinewave couldn’t reach its service. Check your connection and try again.'); setConnectionStatus('error'); }
    });
    return () => controller.abort();
  }, [api, loaded, configurationError, connectionRetry]);
  function retryConnection() { setConnectionStatus('checking'); setConnectionRetry(value => value + 1); }
  function openTitle(m: Movie) { if (api?.provider === 'watchmode' && m.provider !== 'watchmode' && m.provider !== 'archive') { Alert.alert('Saved in your previous catalogue', 'Search for this title in Watchmode to see current viewing options. Your saved entry is preserved.'); return; } setDetail(null); setMiniPlayer(false); setPlayback({ movie: m, season: library.progress[m.id]?.season || 1, episode: library.progress[m.id]?.episode || 1 }); }
  function toggle(m: Movie) { setLibrary(v => ({ ...v, saved: v.saved.some(x => x.id === m.id) ? v.saved.filter(x => x.id !== m.id) : [...v.saved, m] })); }
  function closePlayback() { setPlayback(null); setMiniPlayer(false); if (Platform.OS !== 'web') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {}); }
  async function minimizePlayback() { if (Platform.OS !== 'web' && width > height) await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {}); setMiniPlayer(true); setDetail(null); }
  useEffect(() => {
    if (!detail && !playback) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (detail) { setDetail(null); return true; }
      if (width > height && Platform.OS !== 'web') { ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {}); return true; }
      if (miniPlayer) { setMiniPlayer(false); return true; }
      closePlayback(); return true;
    });
    return () => subscription.remove();
  }, [detail, playback, miniPlayer, width, height]);
  function record(p: Progress) { const lastWatchedAt = new Date().toISOString(); setLibrary(v => {
    const key = `${p.movie.id}:${p.season}:${p.episode}`;
    const history = [{ ...p, lastWatchedAt }, ...v.history.filter(item => `${item.movie.id}:${item.season}:${item.episode}` !== key)].slice(0, 100);
    const progress = { ...v.progress };
    if (p.event === 'ended') delete progress[p.movie.id]; else { delete progress[p.movie.id]; progress[p.movie.id] = { ...p, lastWatchedAt }; }
    return { ...v, progress, history };
  }); }
  return <ArtworkBackend.Provider value={base}><View style={{ flex: 1, backgroundColor: C.bg }}><SafeAreaView style={s.screen}><StatusBar style="light" hidden={!!playback && !miniPlayer && width > height} />{!loaded || connectionStatus === 'checking' ? <BrandLoading /> : !api || connectionStatus === 'error' ? <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}><Empty icon="cloud-offline-outline" title={!api ? 'Cinewave isn’t configured' : 'Unable to connect'} body={connectionError} label="Retry" action={retryConnection}/></View> : settings ? <ScrollView contentContainerStyle={{ padding: 24 }}><BrandMark size={64}/><Text style={[s.h2, { marginTop: 20 }]}>Settings</Text><Text style={s.body}>Connected to Cinewave. Your saved titles and watch history are kept on this device.</Text><View style={{ gap: 12 }}><Button label="Check connection" secondary onPress={retryConnection}/><Button label="Back to library" onPress={() => setSettings(false)}/></View></ScrollView> : <>
    <View style={{ flex: 1 }}>{tab === 'home' ? <Home api={api} open={openTitle} library={library} toggle={toggle} onSearch={() => setTab('search')} watch={m => { setMiniPlayer(false); setPlayback({ movie: m, season: library.progress[m.id]?.season || 1, episode: library.progress[m.id]?.episode || 1 }); }} /> : tab === 'search' ? <Discover api={api} open={openTitle} /> : tab === 'saved' ? <ScrollView contentContainerStyle={{ padding: 24 }}><Text style={s.eyebrow}>THE GOOD STUFF, SAVED</Text><Text style={s.pageTitle}>My List</Text>{!library.saved.length ? <Empty icon="bookmark-outline" title="Your next watches live here" body="Tap + on any title to keep it close. Your list is saved on this device." /> : <View style={[s.grid, { marginTop: 24 }]}>{library.saved.map(m => <Poster key={m.id} movie={m} onPress={() => openTitle(m)} />)}</View>}</ScrollView> : <ScrollView contentContainerStyle={{ padding: 24 }}><Text style={s.eyebrow}>MAKE YOURSELF AT HOME</Text><Text style={s.pageTitle}>Your space</Text><View style={[s.panel, { marginTop: 24 }]}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}><BrandMark size={58}/><View><Text style={s.h2}>Your cinema, your way</Text><Text style={s.meta}>Saved on this device</Text></View></View><View style={{ flexDirection: 'row', gap: 24, marginTop: 22 }}><View><Text style={[s.h2, { color: C.accent }]}>{library.saved.length}</Text><Text style={s.meta}>SAVED TITLES</Text></View><View><Text style={[s.h2, { color: C.green }]}>{Object.keys(library.progress).length}</Text><Text style={s.meta}>STARTED</Text></View><View><Text style={s.h2}>{Math.floor(Object.values(library.progress).reduce((total, p) => total + p.seconds, 0) / 60)}</Text><Text style={s.meta}>RESUME MINUTES</Text></View></View></View><View style={{ gap: 12, marginTop: 16 }}><Button label="Open my watchlist" icon="bookmark-outline" secondary onPress={() => setTab('saved')}/><Button label="Account settings" icon="settings-outline" secondary onPress={() => setSettings(true)}/></View>{!!Object.keys(library.progress).length && <View style={{ marginTop: 24 }}><Text style={s.h2}>Pick up where you left off</Text><ScrollView horizontal contentContainerStyle={{ paddingTop: 16 }}>{Object.values(library.progress).slice(-8).reverse().map(p => <Poster key={p.movie.id} movie={p.movie} onPress={() => openTitle(p.movie)}/>)}</ScrollView></View>}<View style={[s.panel, { marginTop: 24 }]}><View style={{flexDirection:'row',justifyContent:'space-between',alignItems:'center'}}><Text style={s.h2}>Watch history</Text>{!!library.history.length && <Pressable accessibilityRole="button" onPress={() => Alert.alert('Clear watch history?', 'Your Continue Watching list will stay as it is.', [{text:'Cancel',style:'cancel'},{text:'Clear',style:'destructive',onPress:()=>setLibrary(v=>({...v,history:[]}))}])}><Text style={{color:C.accent}}>Clear</Text></Pressable>}</View>{!library.history.length ? <Text style={s.body}>Movies and episodes appear here as you watch.</Text> : library.history.slice().sort((a,b)=>b.lastWatchedAt.localeCompare(a.lastWatchedAt)).map(entry=><View key={`${entry.movie.id}:${entry.season}:${entry.episode}`} style={{flexDirection:'row',alignItems:'center',gap:12,marginTop:14}}><Pressable accessibilityRole="button" onPress={()=>openTitle(entry.movie)}><Image source={entry.movie.poster?{uri:entry.movie.poster}:undefined} style={{width:48,height:68,borderRadius:8,backgroundColor:C.panel}}/></Pressable><Pressable accessibilityRole="button" onPress={()=>openTitle(entry.movie)} style={{flex:1}}><Text numberOfLines={1} style={{color:C.text,fontWeight:'700'}}>{entry.movie.title}</Text><Text style={s.meta}>{entry.movie.series?`Season ${entry.season} · Episode ${entry.episode}`:'Movie'} · {new Date(entry.lastWatchedAt).toLocaleDateString()}</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel={`Remove ${entry.movie.title} from watch history`} onPress={()=>setLibrary(v=>({...v,history:v.history.filter(item=>`${item.movie.id}:${item.season}:${item.episode}`!==`${entry.movie.id}:${entry.season}:${entry.episode}`)}))} style={{padding:8}}><Icon name="close" color={C.muted} size={19}/></Pressable></View>)}</View><Text style={s.footnote}>Cinewave · Version 1.0.0{'\n'}Cinewave · Stories after dark.</Text></ScrollView>}</View>
    <View style={s.nav}>{([['home', 'Home', 'home-outline'], ['search', 'Discover', 'search-outline'], ['saved', 'My List', 'bookmark-outline'], ['profile', 'Your space', 'person-outline']] as const).map(([id, label, icon]) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === id }} key={id} onPress={() => setTab(id)} style={s.navItem}><Icon name={icon} color={tab === id ? C.accent : C.muted} size={23} /><Text style={[s.navLabel, tab === id && { color: C.accent }]}>{label}</Text>{tab === id && <View style={s.navDot} />}</Pressable>)}</View>
    <Modal visible={!!detail} animationType="slide" onRequestClose={() => setDetail(null)} presentationStyle="fullScreen" supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>{detail && api ? <Details key={detail.id} api={api} initial={detail} onSelect={openTitle} onClose={() => setDetail(null)} saved={library.saved.some(m => m.id === detail.id)} toggle={toggle} play={p => { setDetail(null); setMiniPlayer(false); setPlayback(p); }} progress={library.progress[detail.id]} /> : null}</Modal>
  </>}</SafeAreaView>
  {playback && api && <MiniPlayerChrome title={playback.movie.title} mini={miniPlayer} onRestore={() => setMiniPlayer(false)} onClose={closePlayback}>{playback.movie.provider === 'watchmode'
    ? <EmbeddedWatch key={playback.movie.id} api={api} playback={playback} progress={library.progress[playback.movie.id]} onProgress={record} onClose={closePlayback} mini={miniPlayer} onMini={minimizePlayback} onSelectEpisode={setPlayback} />
    : <Watch key={playback.movie.id} api={api} playback={playback} progress={library.progress[playback.movie.id]} onProgress={record} onClose={closePlayback} mini={miniPlayer} onMini={minimizePlayback} onSelectEpisode={setPlayback} saved={library.saved.some(movie => movie.id === playback.movie.id)} onToggleSaved={toggle} onInfo={setDetail} onSelectTitle={openTitle} />}</MiniPlayerChrome>}
  </View></ArtworkBackend.Provider>;
}
const baseStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg }, center: { alignItems: 'center', justifyContent: 'center' }, setup: { padding: 26, paddingTop: 50, flexGrow: 1 }, logoMark: { width: 76, height: 76, borderRadius: 24, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  brand: { color: C.text, fontSize: 32, fontWeight: '800', letterSpacing: -1.4 }, eyebrow: { color: C.accent, fontSize: 10, letterSpacing: 2, fontWeight: '700', marginBottom: 6 }, heroTitle: { color: C.text, fontSize: 35, fontWeight: '800', letterSpacing: -1, lineHeight: 41 }, pageTitle: { color: C.text, fontSize: 34, fontWeight: '800', marginTop: 6, letterSpacing: -.8 }, h2: { color: C.text, fontSize: 19, fontWeight: '700', letterSpacing: -.3 }, body: { color: C.muted, fontSize: 14, lineHeight: 23, marginVertical: 12 }, meta: { color: C.muted, fontSize: 11, lineHeight: 18 },
  panel: { padding: 20, backgroundColor: C.panel, borderRadius: 22, borderWidth: 1, borderColor: C.line }, label: { color: C.muted, fontSize: 10, letterSpacing: 1.4, fontWeight: '700', marginTop: 20, marginBottom: 10 }, input: { backgroundColor: C.bg, color: C.text, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 14, fontSize: 14, marginBottom: 16 },
  button: { backgroundColor: C.accent, minHeight: 50, borderRadius: 13, paddingHorizontal: 20, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 }, secondary: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }, buttonText: { color: C.bg, fontWeight: '800', fontSize: 14 }, footnote: { color: C.muted, fontSize: 12, lineHeight: 20, marginTop: 24 }, error: { color: '#FFA49D', fontSize: 13, lineHeight: 21, marginBottom: 18 },
  pageHeader: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, avatar: { width: 42, height: 42, borderRadius: 15, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }, chips: { paddingHorizontal: 24, paddingBottom: 20, gap: 8 }, chip: { borderRadius: 30, borderWidth: 1, borderColor: C.line, paddingHorizontal: 17, paddingVertical: 10, backgroundColor: C.panel }, chipActive: { backgroundColor: C.accent, borderColor: C.accent }, chipText: { color: C.muted, fontSize: 12, fontWeight: '600' },
  hero: { height: 430, marginHorizontal: 20, borderRadius: 24, overflow: 'hidden', backgroundColor: C.panel, marginBottom: 26 }, heroGradient: { flex: 1, justifyContent: 'flex-end', padding: 24 }, featureLabel: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 12 }, dot: { width: 6, height: 6, backgroundColor: C.green, borderRadius: 3 }, featureText: { color: C.green, fontSize: 9, letterSpacing: 2, fontWeight: '700' }, sectionTitle: { color: C.text, fontSize: 19, fontWeight: '700', marginHorizontal: 24, marginBottom: 18 }, sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 24, alignItems: 'center', marginBottom: 18 }, row: { paddingLeft: 24, paddingRight: 10 },
  poster: { borderRadius: 14, backgroundColor: C.panel, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }, rating: { position: 'absolute', top: 8, right: 8, borderRadius: 7, backgroundColor: '#10120FDD', paddingHorizontal: 6, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 4 }, ratingText: { color: C.text, fontSize: 10, fontWeight: '700' }, cardTitle: { color: C.text, fontSize: 12, fontWeight: '600', marginBottom: 3 }, grid: { flexDirection: 'row', flexWrap: 'wrap' }, loading: { minHeight: 300, justifyContent: 'center', alignItems: 'center', padding: 24 }, empty: { alignItems: 'center', paddingVertical: 46, paddingHorizontal: 22 }, emptyIcon: { backgroundColor: C.panel, width: 80, height: 80, borderRadius: 26, justifyContent: 'center', alignItems: 'center', marginBottom: 22 }, emptyBody: { color: C.muted, fontSize: 14, lineHeight: 23, textAlign: 'center', marginTop: 12, marginBottom: 24, maxWidth: 340 },
  searchBox: { marginHorizontal: 24, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 15, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, gap: 12 }, searchInput: { color: C.text, flex: 1, fontSize: 14, paddingVertical: 16 }, nav: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line, paddingTop: 14, paddingBottom: 8, backgroundColor: C.bg }, navItem: { flex: 1, alignItems: 'center', minHeight: 48 }, navLabel: { fontSize: 10, color: C.muted, marginTop: 5, fontWeight: '500' }, navDot: { height: 3, width: 12, borderRadius: 2, marginTop: 5, backgroundColor: C.accent },
  miniWindow: { position: 'absolute', zIndex: 50, elevation: 20, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', borderWidth: 1, borderColor: C.line, shadowColor: '#000', shadowOpacity: .45, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } }, miniChrome: { position: 'absolute', zIndex: 3, top: 0, left: 0, right: 0, height: 34, backgroundColor: '#151020EE', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5 }, miniHandle: { flex: 1, minWidth: 0, height: 34, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 5 }, miniTitle: { color: C.text, fontSize: 10, fontWeight: '700', flex: 1 }, miniAction: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  detailArt: { height: 370, backgroundColor: C.panel }, close: { margin: 20, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#10120FBB' }, actions: { flexDirection: 'row', gap: 10, alignItems: 'center' }, saveButton: { width: 52, height: 50, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }, cast: { width: 80, marginRight: 16 }, castImage: { width: 70, height: 70, borderRadius: 35, backgroundColor: C.panel, marginBottom: 10 }, episode: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, gap: 14, borderBottomWidth: 1, borderBottomColor: C.line }, episodeNumber: { backgroundColor: C.panel, width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }, watchHeader: { padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }, video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
});

const serif = Platform.OS === 'ios' ? 'System' : 'sans-serif';
const s = { ...baseStyles, ...StyleSheet.create({
  brand: { color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -1.8 },
  heroTitle: { color: C.text, fontFamily: serif, fontSize: 31, fontWeight: '800', lineHeight: 38, letterSpacing: -.7 },
  pageTitle: { color: C.text, fontFamily: serif, fontSize: 30, fontWeight: '800', marginTop: 8, letterSpacing: -.7 },
  eyebrow: { color: C.accent, fontSize: 8, letterSpacing: 2.1, fontWeight: '700', marginBottom: 6 },
  h2: { color: C.text, fontSize: 20, fontFamily: serif, letterSpacing: -.3 },
  button: { backgroundColor: C.accent, minHeight: 50, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  secondary: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line },
  panel: { padding: 22, backgroundColor: C.panel, borderRadius: 15, borderWidth: 1, borderColor: C.line },
  poster: { borderRadius: 9, backgroundColor: C.panel, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  searchBox: { marginHorizontal: 24, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 28, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 19, gap: 12 },
  chip: { borderRadius: 30, borderWidth: 1, borderColor: C.line, paddingHorizontal: 17, paddingVertical: 11, backgroundColor: C.panel },
  chipActive: { backgroundColor: C.accent, borderColor: C.accent },
  nav: { flexDirection: 'row', borderWidth: 1, borderColor: C.line, paddingTop: 15, paddingBottom: 10, backgroundColor: C.panel, marginHorizontal: 0, marginBottom: 0, borderRadius: 0 },
  navItem: { flex: 1, alignItems: 'center', minHeight: 44 },
  navLabel: { fontSize: 9, color: C.muted, marginTop: 5, fontWeight: '600' },
  navDot: { height: 3, width: 3, borderRadius: 2, marginTop: 5, backgroundColor: C.accent },
  saveButton: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.line },
  detailArt: { height: 400, backgroundColor: C.panel },
}) };
