import { ImageBackground } from './ArtworkImage';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer } from 'expo-video';
import { Api } from './api';
import type { Movie, Stream } from './catalog';
import { colors as C } from './theme';
type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; event?: string };
type Props = { api: Api; playback: Playback; onClose: () => void; progress?: Progress; onProgress: (p: Progress) => void };
const serif = Platform.OS === 'ios' ? 'Georgia' : Platform.OS === 'web' ? 'Georgia, serif' : 'serif';
function Player({ stream, playback, resume, record }: { stream: Stream; playback: Playback; resume: number; record: (p: Progress) => void }) {
  const last = useRef(resume); const startAt = useRef(resume); const callback = useRef(record); callback.current = record;
  const player = useVideoPlayer({ uri: stream.url, headers: stream.cookie ? { Cookie: stream.cookie } : undefined, contentType: stream.isHls ? 'hls' : /\.mpd(?:\?|$)/i.test(stream.url) ? 'dash' : 'auto' }, p => { p.timeUpdateEventInterval = 5; p.play(); });
  const { status, error } = useEvent(player, 'statusChange', { status: player.status });
  const [audioTracks, setAudioTracks] = useState(player.availableAudioTracks);
  const [subtitleTracks, setSubtitleTracks] = useState(player.availableSubtitleTracks);
  const [audioLanguage, setAudioLanguage] = useState('');
  const [subtitleLanguage, setSubtitleLanguage] = useState('off');
  useEffect(() => {
    const sub = player.addListener('sourceLoad', async ({ availableAudioTracks, availableSubtitleTracks }) => {
      setAudioTracks(availableAudioTracks); setSubtitleTracks(availableSubtitleTracks);
      const [preferredAudio, preferredSubtitle] = await Promise.all([AsyncStorage.getItem('cinewave:audio-language').catch(()=>null), AsyncStorage.getItem('cinewave:subtitle-language').catch(()=>null)]);
      const audio = availableAudioTracks.find(track => track.language === preferredAudio) || availableAudioTracks.find(track => track.isDefault) || null;
      const captions = preferredSubtitle === 'off' ? null : availableSubtitleTracks.find(track => track.language === preferredSubtitle) || null;
      if (audio) { player.audioTrack = audio; setAudioLanguage(audio.language || audio.label); }
      if (preferredSubtitle && captions) { player.subtitleTrack = captions; setSubtitleLanguage(captions.language || captions.label); }
      else if (preferredSubtitle === 'off') { player.subtitleTrack = null; setSubtitleLanguage('off'); }
    });
    const audioChange = player.addListener('audioTrackChange', ({ audioTrack }) => setAudioLanguage(audioTrack?.language || audioTrack?.label || 'Auto'));
    const subtitleChange = player.addListener('subtitleTrackChange', ({ subtitleTrack }) => setSubtitleLanguage(subtitleTrack?.language || subtitleTrack?.label || 'off'));
    return () => { sub.remove(); audioChange.remove(); subtitleChange.remove(); };
  }, [player]);
  useEffect(() => {
    let sought = false;
    const seek = () => { if (!sought && startAt.current > 0) { player.currentTime = startAt.current; sought = true; } };
    if (player.status === 'readyToPlay') seek();
    const sub = player.addListener('sourceLoad', seek); return () => sub.remove();
  }, [player]);
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => callback.current({ ...playback, seconds: player.duration, event: 'ended' }));
    return () => sub.remove();
  }, [player, playback]);
  useEffect(() => {
    const sub = player.addListener('timeUpdate', ({ currentTime }) => {
      if (Math.abs(currentTime - last.current) >= 5) { last.current = currentTime; callback.current({ ...playback, seconds: currentTime }); }
    }); return () => sub.remove();
  }, [player, playback]);
  return <><VideoView player={player} style={w.video} nativeControls fullscreenOptions={{ enable: true }} allowsPictureInPicture contentFit="contain" />
    {!!audioTracks.length && <View style={{paddingHorizontal:20,paddingTop:12,gap:7}}><Text style={w.headerLabel}>AUDIO LANGUAGE</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>{audioTracks.map((track,i)=>{const label=track.label || track.language || `Track ${i+1}`;const selected=audioLanguage===(track.language || track.label);return <Pressable key={`${track.id||track.language||label}-${i}`} accessibilityRole="button" accessibilityState={{selected}} onPress={async()=>{const position=player.currentTime;player.audioTrack=track;setAudioLanguage(track.language||track.label);await AsyncStorage.setItem('cinewave:audio-language',track.language||'');if(player.currentTime<position-1)player.currentTime=position;}} style={[w.quality,selected&&{backgroundColor:C.accent}]}><Text style={{color:selected?C.bg:C.text,fontSize:11}}>{label}</Text></Pressable>;})}</ScrollView></View>}
    {!!subtitleTracks.length && <View style={{paddingHorizontal:20,paddingTop:12,gap:7}}><Text style={w.headerLabel}>SUBTITLES</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}><Pressable accessibilityRole="button" accessibilityState={{selected:subtitleLanguage==='off'}} onPress={async()=>{player.subtitleTrack=null;setSubtitleLanguage('off');await AsyncStorage.setItem('cinewave:subtitle-language','off');}} style={[w.quality,subtitleLanguage==='off'&&{backgroundColor:C.accent}]}><Text style={{color:subtitleLanguage==='off'?C.bg:C.text,fontSize:11}}>Off</Text></Pressable>{subtitleTracks.map((track,i)=>{const label=track.label||track.language||`Track ${i+1}`;const selected=subtitleLanguage===(track.language||track.label);return <Pressable key={`${track.id||track.language||label}-${i}`} accessibilityRole="button" accessibilityState={{selected}} onPress={async()=>{player.subtitleTrack=track;setSubtitleLanguage(track.language||track.label);await AsyncStorage.setItem('cinewave:subtitle-language',track.language||'');}} style={[w.quality,selected&&{backgroundColor:C.accent}]}><Text style={{color:selected?C.bg:C.text,fontSize:11}}>{label}</Text></Pressable>;})}</ScrollView></View>}
    {status === 'loading' && <ActivityIndicator color={C.accent} style={{ margin: 20 }} />}{status === 'error' && <View accessibilityRole="alert" style={w.inlineError}><Text style={w.errorTitle}>Your device could not play this stream.</Text><Text style={w.body}>{error?.message || 'The media server or video format may be unavailable.'}</Text></View>}</>;
}
export default function Watch({ api, playback, onClose, progress, onProgress }: Props) {
  const [stream, setStream] = useState<Stream | null>(null); const [error, setError] = useState(''); const [quality, setQuality] = useState('720p'); const [reload, setReload] = useState(0); const [reconnect, setReconnect] = useState(false); const [openingError, setOpeningError] = useState('');
  const resume = useRef(progress?.season === playback.season && progress.episode === playback.episode ? progress.seconds : 0);
  useEffect(() => {
    const controller = new AbortController(); setStream(null); setError('');
    const resolve = async () => {
      if (reconnect) await api.connect();
      if (controller.signal.aborted) return;
      const result = await api.stream(playback.movie.id, playback.season, playback.episode, quality, controller.signal);
      if (Platform.OS === 'ios' && /\.mpd(?:\?|$)/i.test(result.url)) throw new Error('MovieBox supplied a DASH stream, which this iPhone player cannot open. An HLS or MP4 source is needed.');
      if (!controller.signal.aborted) setStream(result);
    };
    resolve().catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'The source is unavailable.'); });
    return () => controller.abort();
  }, [api, playback, quality, reload, reconnect]);
  const notice = error.includes('discontinued-version notice');
  function record(p: Progress) { resume.current = p.seconds; onProgress(p); }
  async function openWebsite() { try { await Linking.openURL(playback.movie.provider === 'archive' ? playback.movie.itemUrl || 'https://archive.org/' : 'https://movie-box.co/'); } catch { setOpeningError('Could not open your browser. Visit movie-box.co manually.'); } }
  return <SafeAreaView style={w.screen}><View style={w.header}><Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={onClose} style={w.back}><Ionicons name="arrow-back" size={21} color={C.text} /></Pressable><Text style={w.headerLabel}>THE SCREENING ROOM</Text><Ionicons name="aperture-outline" size={20} color={C.accent} /></View><ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
    {error ? <>
      <ImageBackground source={playback.movie.poster ? { uri: playback.movie.poster } : undefined} blurRadius={5} style={w.intermission}><LinearGradient colors={['#10120F88', '#10120F']} style={StyleSheet.absoluteFill} /><View style={w.orbit}><View style={w.orbitInner}><Ionicons name="pause" size={29} color={C.accent} /></View><View style={w.orbitDot} /></View><Text style={w.kicker}>AN UNEXPECTED INTERMISSION</Text><Text style={w.intermissionTitle}>{notice ? 'The story is\non hold.' : 'A quiet screen.\nFor the moment.'}</Text></ImageBackground>
      <View style={w.errorCard} accessibilityRole="alert"><View style={w.errorRow}><View style={w.statusDot} /><Text style={w.errorLabel}>{notice ? 'SOURCE NOTICE DETECTED' : 'SOURCE UNAVAILABLE'}</Text></View><Text style={w.errorTitle}>{notice ? 'MovieBox sent an update clip.' : 'The movie source could not be opened.'}</Text><Text style={w.body}>{notice ? 'The service returned its 23-second app-update message instead of this title. A fresh connection may help a stale session; the source still needs to return the actual movie.' : error}</Text><Pressable accessibilityRole="button" onPress={() => { setReconnect(true); setReload(v => v + 1); }} style={w.primary}><Ionicons name="refresh" size={18} color={C.bg} /><Text style={w.primaryText}>Reconnect & retry</Text></Pressable><Pressable accessibilityRole="button" onPress={openWebsite} style={w.secondary}><Text style={w.secondaryText}>{playback.movie.provider === 'archive' ? 'Open Internet Archive item' : 'Open MovieBox website'}</Text><Ionicons name="open-outline" size={17} color={C.text} /></Pressable><Text style={w.hint}>Opens the source website in your browser. Availability there may differ.</Text>{!!openingError && <Text style={w.body}>{openingError}</Text>}</View>
    </> : stream ? <Player stream={stream} playback={playback} resume={resume.current} record={record} /> : <View style={w.loading}><ActivityIndicator color={C.accent} /><Text style={w.loadingTitle}>{reconnect ? 'A fresh start…' : 'Setting the scene…'}</Text><Text style={w.body}>Connecting to your movie source.</Text></View>}
    <View style={w.titleBlock}><Text style={w.kicker}>{stream ? 'NOW PLAYING' : 'YOUR SELECTION'}</Text><Text style={w.title}>{playback.movie.title}</Text><Text style={w.body}>{playback.movie.series ? `Season ${playback.season}  /  Episode ${playback.episode}` : [playback.movie.year, playback.movie.runtime].filter(Boolean).join('  /  ')}</Text>{!!stream?.variants?.length && <View style={w.qualities}>{stream.variants.map(v => <Pressable key={v.id} accessibilityRole="button" onPress={() => setQuality(v.id)} style={[w.quality, stream.selectedVariant === v.id && { backgroundColor: C.accent }]}><Text style={{ color: stream.selectedVariant === v.id ? C.bg : C.text, fontSize: 11 }}>{v.label}</Text></Pressable>)}</View>}{!!stream?.qualityList?.length && <><Text style={w.headerLabel}>PICTURE QUALITY</Text><View style={w.qualities}>{stream.qualityList.map(q => <Pressable key={q} accessibilityRole="button" accessibilityState={{ selected: q === quality }} style={[w.quality, q === quality && { backgroundColor: C.accent }]} onPress={() => { setReconnect(false); setQuality(q); }}><Text style={{ color: q === quality ? C.bg : C.text, fontSize: 11 }}>{q}</Text></Pressable>)}</View></>}<Pressable accessibilityRole="button" onPress={onClose} style={w.returnLink}><Ionicons name="arrow-back" size={15} color={C.muted} /><Text style={w.hint}>Back to the story</Text></Pressable></View>
  </ScrollView></SafeAreaView>;
}
const w = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg }, header: { padding: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, back: { width: 40, height: 40, borderWidth: 1, borderColor: C.line, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }, headerLabel: { color: C.muted, fontSize: 8, letterSpacing: 2 }, video: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' }, loading: { alignItems: 'center', padding: 45, paddingVertical: 80 }, loadingTitle: { fontFamily: serif, color: C.text, fontSize: 28, marginTop: 23 }, intermission: { height: 330, alignItems: 'center', justifyContent: 'center' }, orbit: { width: 92, height: 92, borderWidth: 1, borderColor: '#D8FC7144', borderRadius: 46, alignItems: 'center', justifyContent: 'center', marginBottom: 24 }, orbitInner: { width: 62, height: 62, backgroundColor: '#D8FC711A', borderRadius: 31, alignItems: 'center', justifyContent: 'center' }, orbitDot: { width: 8, height: 8, borderRadius: 4, position: 'absolute', top: 9, right: 9, backgroundColor: C.accent }, kicker: { color: C.accent, fontSize: 8, letterSpacing: 2, fontWeight: '700' }, intermissionTitle: { color: C.text, fontFamily: serif, fontSize: 36, lineHeight: 40, textAlign: 'center', marginTop: 13, fontStyle: 'italic' }, errorCard: { marginHorizontal: 22, borderRadius: 15, padding: 21, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }, errorRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 15 }, statusDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: C.green }, errorLabel: { color: C.green, fontSize: 7, letterSpacing: 1.5 }, errorTitle: { color: C.text, fontSize: 15, lineHeight: 21, fontWeight: '700' }, body: { color: C.muted, fontSize: 12, lineHeight: 21, marginTop: 11, marginBottom: 17 }, primary: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 9, backgroundColor: C.accent, borderRadius: 28, padding: 15, minHeight: 48 }, primaryText: { color: C.bg, fontSize: 12, fontWeight: '800' }, secondary: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, borderRadius: 28, borderWidth: 1, borderColor: C.line, padding: 14, marginTop: 10 }, secondaryText: { color: C.text, fontSize: 12 }, hint: { color: C.muted, fontSize: 10, lineHeight: 17, marginTop: 10 }, titleBlock: { padding: 24, paddingTop: 30 }, title: { color: C.text, fontSize: 28, fontFamily: serif, lineHeight: 35, marginTop: 12 }, returnLink: { flexDirection: 'row', gap: 9, alignItems: 'center', marginTop: 15 }, qualities: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 15 }, quality: { borderRadius: 20, paddingVertical: 10, paddingHorizontal: 15, borderWidth: 1, borderColor: C.line }, inlineError: { margin: 20, borderWidth: 1, borderColor: C.line, borderRadius: 12, padding: 18 },
});
