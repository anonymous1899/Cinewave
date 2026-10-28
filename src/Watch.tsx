import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, PanResponder, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import * as ScreenOrientation from 'expo-screen-orientation';
import { NavigationBar } from 'expo-navigation-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer, isPictureInPictureSupported, type AudioTrack, type SubtitleTrack } from 'expo-video';
import { Api } from './api';
import { usePlayerBrightness } from './usePlayerBrightness';
import { languageName, normalizeLanguage, audioKey, selectedAudioKey } from './audioLanguage';
import type { Movie, Season, Stream } from './catalog';
import { colors as C } from './theme';
import PlayerDetails, { PlayerHeader } from './PlayerDetails';
import { useLandscape } from './useLandscape';
import { BrandMark } from './Brand';

type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; duration?: number; event?: string };
type Props = {
  api: Api; playback: Playback; onClose: () => void; progress?: Progress; onProgress: (p: Progress) => void;
  mini: boolean; onMini: () => void; onSelectEpisode: (p: Playback) => void;
  saved: boolean; onToggleSaved: (movie: Movie) => void; onInfo: (movie: Movie) => void; onSelectTitle: (movie: Movie) => void;
};
type TrackChoice = { key: string; label: string; track: AudioTrack | SubtitleTrack | null };
type Picker = 'audio' | 'subtitles' | 'settings' | 'season' | 'download' | null;
type GestureHint = { icon: 'sunny' | 'volume-high' | 'play-back' | 'play-forward'; label: string } | null;
const AUDIO_PREF = 'cinewave:audio-language';
const SUBTITLE_PREF = 'cinewave:subtitle-language';
const SPEED_PREF = 'cinewave:playback-speed';
const AUTOPLAY_PREF = 'cinewave:autoplay';
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function lang(track: AudioTrack | SubtitleTrack, index: number) {
  if (track.label?.trim()) return track.label.trim();
  return languageName(track.language || '') || `Track ${index + 1}`;
}
function clock(seconds: number) { if (!Number.isFinite(seconds) || seconds < 0) return '0:00'; const n = Math.floor(seconds); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; }
function Sheet({ visible, title, children, onClose }: { visible: boolean; title: string; children: React.ReactNode; onClose: () => void }) {
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><Pressable style={styles.sheetShade} onPress={onClose}><Pressable style={styles.sheet} onPress={event => event.stopPropagation()}><View style={styles.sheetHandle}/><View style={styles.sheetHeader}><Text style={styles.sheetTitle}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.iconButton}><Ionicons name="close" size={21} color={C.text}/></Pressable></View>{children}</Pressable></Pressable></Modal>;
}

function ChoiceList({ choices, selected, onPick }: { choices: { key: string; label: string; detail?: string }[]; selected: string; onPick: (key: string) => void }) {
  return <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>{choices.map(item => <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: item.key === selected }} onPress={() => onPick(item.key)} style={styles.choice}><View style={{ flex: 1 }}><Text style={[styles.choiceText, item.key === selected && { color: C.accent }]}>{item.label}</Text>{item.detail && <Text style={styles.choiceDetail}>{item.detail}</Text>}</View>{item.key === selected && <Ionicons name="checkmark-circle" size={19} color={C.accent}/>}</Pressable>)}</ScrollView>;
}

function SeekBar({ current, duration, buffered, onSeek }: { current: number; duration: number; buffered: number; onSeek: (value: number) => void }) {
  const width = useRef(1); const start = useRef(0); const [preview, setPreview] = useState<number | null>(null); const value = preview ?? current;
  const ratio = duration > 0 ? Math.min(1, Math.max(0, value / duration)) : 0; const bufferedRatio = duration > 0 ? Math.min(1, Math.max(0, buffered / duration)) : 0;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: event => { start.current = Math.max(0, Math.min(duration, event.nativeEvent.locationX / Math.max(1, width.current) * duration)); setPreview(start.current); },
    onPanResponderMove: (_event, gesture) => setPreview(Math.max(0, Math.min(duration, start.current + gesture.dx / Math.max(1, width.current) * duration))),
    onPanResponderRelease: (_event, gesture) => { const next = Math.max(0, Math.min(duration, start.current + gesture.dx / Math.max(1, width.current) * duration)); setPreview(null); onSeek(next); },
    onPanResponderTerminate: () => setPreview(null),
  }), [duration, onSeek]);
  return <View accessibilityRole="adjustable" accessibilityLabel={`Playback position ${clock(current)} of ${clock(duration)}`} onLayout={event => { width.current = event.nativeEvent.layout.width; }} accessibilityValue={{ min: 0, max: duration, now: current }} accessibilityActions={[{ name: 'increment', label: 'Forward 10 seconds' }, { name: 'decrement', label: 'Back 10 seconds' }]} onAccessibilityAction={event => onSeek(Math.max(0, Math.min(duration, current + (event.nativeEvent.actionName === 'increment' ? 10 : -10))))} style={styles.seekTouch} {...pan.panHandlers}><View style={styles.seekTrack}><View style={[styles.seekBuffered, { width: `${bufferedRatio * 100}%` }]}/><LinearGradient colors={[C.accent, C.green]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.seekFill, { width: `${ratio * 100}%` }]}/><View style={[styles.seekThumb, { left: `${ratio * 100}%` }]}/></View></View>;
}

function NativePlayer({ stream, playback, resume, onProgress, landscape, mini, onMini, onRetry, onEnded, selectedQuality, onQuality, autoplay, onAutoplayChange, registerAudioControl }: { stream: Stream; playback: Playback; resume: number; onProgress: (p: Progress) => void; landscape: boolean; mini: boolean; onMini: () => void; onClose: () => void; onRetry: () => void; onEnded: (autoplay: boolean) => void; selectedQuality: string; onQuality: (quality: string, position: number) => void; autoplay: boolean; onAutoplayChange: (value: boolean) => void; registerAudioControl: (callback: () => void, label: string, getPosition: () => number) => void }) {
  const player = useVideoPlayer({ uri: stream.url, headers: stream.cookie ? { Cookie: stream.cookie } : undefined, contentType: stream.isHls ? 'hls' : /\.mpd(?:\?|$)/i.test(stream.url) ? 'dash' : 'auto', metadata: { title: playback.movie.title, artist: 'Cinewave' } }, instance => { instance.timeUpdateEventInterval = 0.5; instance.staysActiveInBackground = true; instance.play(); });
  const videoView = useRef<VideoView>(null); const latestProgress = useRef(onProgress); const lastSaved = useRef(resume); const didResume = useRef(false);
  useEffect(() => { latestProgress.current = onProgress; }, [onProgress]);
  const { status, error } = useEvent(player, 'statusChange', { status: player.status }); const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const [current, setCurrent] = useState(resume); const [buffered, setBuffered] = useState(0); const [audioTracks, setAudioTracks] = useState<AudioTrack[]>([]); const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [audioLanguage, setAudioLanguage] = useState(''); const [subtitleLanguage, setSubtitleLanguage] = useState('off');
  const [picker, setPicker] = useState<Picker>(null); const [controls, setControls] = useState(true); const [scale, setScale] = useState<'contain' | 'cover' | 'fill'>('contain');
  const [speed, setSpeed] = useState(1); const [locked, setLocked] = useState(false); const [gestureHint, setGestureHint] = useState<GestureHint>(null); const [volume, setVolume] = useState(player.volume); const [toast, setToast] = useState(''); const [loadTimedOut, setLoadTimedOut] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState(0); const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageWidth = useWindowDimensions().width; const gestureStart = useRef({ x: 0, y: 0, current: 0, brightness: 0 }); const gestureType = useRef<'brightness' | 'volume' | 'seek' | null>(null); const seekPending = useRef(false); const lastTap = useRef(0); const accumulated = useRef(0);
  const brightness = usePlayerBrightness();
  const insets = useSafeAreaInsets();
  const pipSupported = Platform.OS !== 'web' && isPictureInPictureSupported();
  const controlStyle = ({ pressed }: { pressed: boolean }) => [styles.roundControl, pressed && styles.controlPressed];
  const duration = player.duration || stream.duration || 0;
  const flashHint = useCallback((hint: GestureHint) => { setGestureHint(hint); if (hintTimer.current) clearTimeout(hintTimer.current); hintTimer.current = setTimeout(() => setGestureHint(null), 1100); }, []);
  const reveal = useCallback(() => { setControls(true); if (controlsTimer.current) clearTimeout(controlsTimer.current); if (player.playing && !locked) controlsTimer.current = setTimeout(() => setControls(false), 3000); }, [locked, player]);
  useEffect(() => { reveal(); return () => { if (controlsTimer.current) clearTimeout(controlsTimer.current); }; }, [reveal]);
  useEffect(() => { if (status === 'readyToPlay') { setLoadTimedOut(false); setAudioTracks(player.availableAudioTracks); setSubtitleTracks(player.availableSubtitleTracks); setAudioLanguage(selectedAudioKey(player.audioTrack, player.availableAudioTracks)); return; } if (status !== 'loading') return; const timeout = setTimeout(() => setLoadTimedOut(true), 30000); return () => clearTimeout(timeout); }, [status, player]);
  useEffect(() => { AsyncStorage.getItem(SPEED_PREF).then(value => { if (value) { const parsed = Number(value); if (SPEEDS.includes(parsed)) { setSpeed(parsed); player.playbackRate = parsed; } } }).catch(() => {}); }, [player]);
  useEffect(() => {
    let active = true;
    const source = player.addListener('sourceLoad', async ({ availableAudioTracks, availableSubtitleTracks }) => {
      setAudioTracks(availableAudioTracks); setSubtitleTracks(availableSubtitleTracks);
      // Start with the engine's actual default; a saved preference must not force a new title.
      setAudioLanguage(selectedAudioKey(player.audioTrack, availableAudioTracks));
      const preferredSubtitle = await AsyncStorage.getItem(SUBTITLE_PREF).catch(() => null);
      if (!active) return;
      const captions = preferredSubtitle && preferredSubtitle !== 'off' ? availableSubtitleTracks.find(track => track.language === preferredSubtitle) || null : null;
      if (preferredSubtitle === 'off' || (preferredSubtitle && !captions)) { player.subtitleTrack = null; setSubtitleLanguage('off'); }
      else if (captions) { player.subtitleTrack = captions; setSubtitleLanguage(captions.language || captions.label || ''); }
    });
    const time = player.addListener('timeUpdate', ({ currentTime, bufferedPosition }) => { setCurrent(currentTime); setBuffered(bufferedPosition); if (Math.abs(currentTime - lastSaved.current) >= 8) { lastSaved.current = currentTime; latestProgress.current({ ...playback, seconds: currentTime, duration: player.duration }); } });
    const audio = player.addListener('audioTrackChange', ({ audioTrack }) => setAudioLanguage(selectedAudioKey(audioTrack, player.availableAudioTracks)));
    const availableAudio = player.addListener('availableAudioTracksChange', ({ availableAudioTracks }) => { setAudioTracks(availableAudioTracks); setAudioLanguage(selectedAudioKey(player.audioTrack, availableAudioTracks)); });
    const availableSubtitles = player.addListener('availableSubtitleTracksChange', ({ availableSubtitleTracks }) => setSubtitleTracks(availableSubtitleTracks));
    const subtitle = player.addListener('subtitleTrackChange', ({ subtitleTrack }) => setSubtitleLanguage(subtitleTrack?.language || subtitleTrack?.label || 'off'));
    const playing = player.addListener('playingChange', ({ isPlaying: playingNow }) => { if (!playingNow) latestProgress.current({ ...playback, seconds: player.currentTime, duration: player.duration, event: 'pause' }); });
    const ended = player.addListener('playToEnd', () => { latestProgress.current({ ...playback, seconds: player.duration, duration: player.duration, event: 'ended' }); onEnded(autoplay); });
    return () => { active = false; source.remove(); time.remove(); audio.remove(); availableAudio.remove(); availableSubtitles.remove(); subtitle.remove(); playing.remove(); ended.remove(); };
  }, [autoplay, onEnded, playback, player]);
  useEffect(() => { if (status !== 'readyToPlay' || didResume.current) return; didResume.current = true; if (resume > 0) player.currentTime = resume; }, [player, resume, status]);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); if (hintTimer.current) clearTimeout(hintTimer.current); }, []);
  useEffect(() => { if (!sleepMinutes) return; const handle = setTimeout(() => { player.pause(); setToast('Sleep timer paused playback'); setSleepMinutes(0); }, sleepMinutes * 60 * 1000); return () => clearTimeout(handle); }, [player, sleepMinutes]);
  const showToast = useCallback((text: string) => { setToast(text); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(''), 2200); }, []);
  const audioChoices: TrackChoice[] = audioTracks.map((track, index) => ({ key: audioKey(track, index), label: lang(track, index), track }));
  const subtitleChoices: TrackChoice[] = [{ key: 'off', label: 'Off', track: null }, ...new Map(subtitleTracks.map((track, index) => { const label = lang(track, index); return [(track.language || label).toLowerCase(), { key: track.language || track.id || String(index), label, track } as TrackChoice]; })).values()];
  const audioLabel = audioChoices.find(choice => choice.key === audioLanguage || choice.track?.language === audioLanguage)?.label || 'Audio';
  const subtitleLabel = subtitleLanguage === 'off' ? 'Subtitles off' : subtitleChoices.find(choice => choice.key === subtitleLanguage || choice.track?.language === subtitleLanguage)?.label || 'Subtitles';
  const qualityChoices = useMemo(() => [{ key: 'auto', label: 'Auto', detail: 'Provider-selected quality' }, ...(stream.qualityList || []).map(q => ({ key: q, label: q })), ...(stream.variants || []).map(v => ({ key: v.id, label: v.label }))].filter((item, index, list) => list.findIndex(other => other.key === item.key) === index), [stream]);
  const showAudio = useCallback(() => { reveal(); setPicker('audio'); }, [reveal]);
  useEffect(() => { registerAudioControl(showAudio, audioLabel, () => player.currentTime); return () => registerAudioControl(() => {}, '', () => 0); }, [registerAudioControl, showAudio, audioLabel, player]);
  const audioSwitch = useRef(false);
  const audioMounted = useRef(true);
  const [audioSwitching, setAudioSwitching] = useState(false);
  useEffect(() => { audioMounted.current = true; return () => { audioMounted.current = false; }; }, []);
  const selectAudio = async (choice: TrackChoice) => {
    if (!choice.track || audioSwitch.current) return;
    audioSwitch.current = true; setAudioSwitching(true);
    let previous: { at: number; captions: SubtitleTrack | null; audio: AudioTrack | null } | null = null;
    try {
      const at = player.currentTime; const captions = player.subtitleTrack;
      previous = { at, captions, audio: player.audioTrack };
      player.audioTrack = choice.track as AudioTrack;
      // This changes a track in the same source; do not remount the player or rotate it.
      if (Math.abs(player.currentTime - at) > 1) player.currentTime = at;
      if (player.subtitleTrack !== captions) player.subtitleTrack = captions;
      setAudioLanguage(choice.key);
      await AsyncStorage.setItem(AUDIO_PREF, normalizeLanguage(choice.track.language || '')).catch(() => {});
      if (!audioMounted.current) return;
      setPicker(null); reveal();
    } catch {
      if (!audioMounted.current) return;
      try { if (previous) { player.audioTrack = previous.audio; player.subtitleTrack = previous.captions; player.currentTime = previous.at; setAudioLanguage(selectedAudioKey(previous.audio, player.availableAudioTracks)); } } catch { /* Keep the existing player mounted. */ }
      showToast('Audio language could not be changed. Your current source is still available.');
    } finally { audioSwitch.current = false; if (audioMounted.current) setAudioSwitching(false); }
  };
  const selectSubtitle = async (choice: TrackChoice) => { player.subtitleTrack = choice.track as SubtitleTrack | null; setSubtitleLanguage(choice.key); await AsyncStorage.setItem(SUBTITLE_PREF, choice.key).catch(() => {}); setPicker(null); reveal(); };
  const chooseSpeed = async (value: string) => { const next = Number(value); setSpeed(next); player.playbackRate = next; await AsyncStorage.setItem(SPEED_PREF, value).catch(() => {}); setPicker(null); };
  const chooseQuality = (value: string) => { onQuality(value === 'auto' ? '' : value, player.currentTime); setPicker(null); };
  const setSleep = (minutes: number) => { setSleepMinutes(minutes); setPicker(null); showToast(minutes ? `Playback pauses in ${minutes} minutes` : 'Sleep timer off'); };
  const toggleFullscreen = async () => { try { await ScreenOrientation.lockAsync(landscape ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE); } catch { showToast('Fullscreen rotation is unavailable on this device'); } };
  const enterPip = async () => { try { await videoView.current?.startPictureInPicture(); } catch { showToast('Picture-in-picture is unavailable on this device'); } };
  const skip = (seconds: number) => { player.seekBy(seconds); flashHint({ icon: seconds < 0 ? 'play-back' : 'play-forward', label: `${seconds > 0 ? '+' : ''}${seconds} sec` }); reveal(); };
  const touchPan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false, onStartShouldSetPanResponderCapture: () => false,
    onMoveShouldSetPanResponder: (_evt, g) => !mini && !locked && (Math.abs(g.dx) > 16 || Math.abs(g.dy) > 16),
    onMoveShouldSetPanResponderCapture: (_evt, g) => !mini && !locked && (Math.abs(g.dx) > 16 || Math.abs(g.dy) > 16),
    onPanResponderGrant: event => { const { locationX } = event.nativeEvent; gestureStart.current = { x: locationX, y: event.nativeEvent.locationY, current: player.currentTime, brightness: brightness.current.current ?? 0.5 }; accumulated.current = 0; seekPending.current = false; },
    onPanResponderMove: (_evt, g) => {
      if (!gestureType.current) gestureType.current = Math.abs(g.dx) > Math.abs(g.dy) ? 'seek' : gestureStart.current.x < stageWidth * 0.42 && brightness.value !== null ? 'brightness' : 'volume';
      const delta = -g.dy / 220;
      if (gestureType.current === 'seek') { const amount = Math.round(g.dx / 9); if (Math.abs(amount) >= 2) { seekPending.current = true; player.currentTime = Math.max(0, Math.min(duration, gestureStart.current.current + amount)); flashHint({ icon: amount < 0 ? 'play-back' : 'play-forward', label: `${amount > 0 ? '+' : ''}${amount}s · ${clock(gestureStart.current.current + amount)}` }); } }
      else if (gestureType.current === 'volume') { const next = Math.max(0, Math.min(1, volume + delta)); player.volume = next; setVolume(next); flashHint({ icon: 'volume-high', label: `${Math.round(next * 100)}%` }); }
      else if (gestureType.current === 'brightness') { const next = Math.max(.05, Math.min(1, gestureStart.current.brightness + delta)); brightness.change(next); flashHint({ icon: 'sunny', label: `${Math.round(next * 100)}%` }); }
      accumulated.current = g.dx;
    },
    onPanResponderRelease: () => { if (seekPending.current) player.currentTime = Math.max(0, Math.min(duration, gestureStart.current.current + Math.round(accumulated.current / 9))); gestureType.current = null; seekPending.current = false; reveal(); },
    onPanResponderTerminate: () => { gestureType.current = null; seekPending.current = false; },
  }), [duration, flashHint, landscape, locked, mini, player, reveal, stageWidth, volume, brightness]);
  const tapStage = (x: number) => { if (locked) { showToast('Screen locked · tap lock to unlock'); return; } const now = Date.now(); if (now - lastTap.current < 280) { skip(x < stageWidth / 2 ? -10 : 10); lastTap.current = 0; return; } lastTap.current = now; const wasVisible = controls; setTimeout(() => { if (lastTap.current === now) { if (wasVisible) { setControls(false); if (controlsTimer.current) clearTimeout(controlsTimer.current); } else reveal(); } }, 285); };
  return <View style={[styles.stage, landscape && styles.stageLandscape, mini && styles.stageMini]}>
    <VideoView ref={videoView} player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit={scale} surfaceType="textureView" allowsPictureInPicture={pipSupported} startsPictureInPictureAutomatically={pipSupported && Platform.OS === 'android' && !landscape} onPictureInPictureStart={() => setControls(false)} onPictureInPictureStop={reveal}/>
    <View {...touchPan.panHandlers} style={StyleSheet.absoluteFill}>
      <Pressable accessibilityLabel="Playback surface" onPress={event => tapStage(event.nativeEvent.locationX)} style={StyleSheet.absoluteFill}/>
    </View>
    {!!error && status === 'error' && <View accessibilityRole="alert" style={styles.playError}><Ionicons name="cloud-offline-outline" size={28} color={C.accent}/><Text style={styles.errorTitle}>We couldn’t start this video</Text><Text style={styles.errorText}>{error.message || 'The source is unavailable. Check your connection or choose another title.'}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View>}
    {loadTimedOut && status === 'loading' && <View accessibilityRole="alert" style={styles.playError}><Ionicons name="time-outline" size={28} color={C.accent}/><Text style={styles.errorTitle}>This source is taking too long</Text><Text style={styles.errorText}>Check your connection or retry playback.</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View>}
    {status === 'loading' && !loadTimedOut && <View pointerEvents="none" style={styles.loading}><View style={styles.loadingMark}><Ionicons name="play" size={21} color="#11131A"/></View><ActivityIndicator color={C.accent}/></View>}
    {!mini && !locked && controls && <View pointerEvents="box-none" style={[styles.overlay, landscape && { paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <LinearGradient pointerEvents="none" colors={['#050608CC', '#05060855', 'transparent']} style={styles.topShade}/><LinearGradient pointerEvents="none" colors={['transparent', '#05060866', '#050608E8']} style={styles.bottomShade}/>
      <View style={styles.topRow}>{landscape && <><Pressable accessibilityLabel="Exit fullscreen" accessibilityRole="button" onPress={toggleFullscreen} style={controlStyle}><Ionicons name="arrow-back" size={22} color="#FFF"/></Pressable><Text numberOfLines={1} style={[styles.topTitle, { flex: 1 }]}>{playback.movie.title}</Text></>}<View style={{ flex: landscape ? 0 : 1 }}/><Pressable accessibilityRole="button" accessibilityLabel="Player settings" onPress={() => setPicker('settings')} style={controlStyle}><Ionicons name="settings-outline" size={20} color="#FFF"/></Pressable></View>
      <View style={styles.middleRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="Seek backward 10 seconds" onPress={() => skip(-10)} style={controlStyle}><Ionicons name="play-back" size={22} color={C.text}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? 'Pause' : 'Play'} onPress={() => { isPlaying ? player.pause() : player.play(); reveal(); }} style={({ pressed }) => [styles.mainPlay, pressed && styles.controlPressed]}><Ionicons name={isPlaying ? 'pause' : 'play'} size={28} color={C.bg}/></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Seek forward 10 seconds" onPress={() => skip(10)} style={controlStyle}><Ionicons name="play-forward" size={22} color={C.text}/></Pressable>
      </View>
      <View style={styles.bottomRow}>
        <SeekBar current={current} duration={duration} buffered={buffered} onSeek={value => { player.currentTime = value; setCurrent(value); reveal(); }}/>
        <View style={styles.progressRow}>
          <Pressable accessibilityRole="button" accessibilityLabel={volume > 0 ? 'Mute' : 'Unmute'} onPress={() => { const next = volume > 0 ? 0 : 1; player.volume = next; setVolume(next); reveal(); }} style={controlStyle}><Ionicons name={volume > 0 ? 'volume-high-outline' : 'volume-mute-outline'} size={21} color={C.text}/></Pressable>
          <Text style={[styles.time, { flex: 1 }]}>{clock(current)} / {clock(duration)}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Floating mini player" onPress={onMini} style={controlStyle}><Ionicons name="copy-outline" size={21} color={C.text}/></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={landscape ? 'Exit fullscreen' : 'Fullscreen and rotate'} onPress={toggleFullscreen} style={controlStyle}><Ionicons name={landscape ? 'contract-outline' : 'scan-outline'} size={24} color={C.text}/></Pressable>
        </View>
      </View>
    </View>}
    {!!gestureHint && !mini && <View pointerEvents="none" style={styles.gestureHint}><Ionicons name={gestureHint.icon} size={22} color="#FFF"/><Text style={styles.gestureText}>{gestureHint.label}</Text></View>}
    {locked && !mini && <Pressable accessibilityRole="button" accessibilityLabel="Unlock player controls" onPress={() => { setLocked(false); reveal(); showToast('Controls unlocked'); }} style={styles.lockUnlock}><Ionicons name="lock-closed" size={18} color="#FFF"/></Pressable>}
    {!!toast && !mini && <View pointerEvents="none" style={styles.toast}><Text style={styles.toastText}>{toast}</Text></View>}
    {mini && <View pointerEvents="box-none" style={styles.miniControls}><Pressable accessibilityLabel={isPlaying ? 'Pause' : 'Play'} onPress={() => isPlaying ? player.pause() : player.play()} style={styles.miniPlay}><Ionicons name={isPlaying ? 'pause' : 'play'} size={22} color="#FFF"/></Pressable><View style={styles.miniProgress}><View style={{ width: `${duration ? Math.min(100, current / duration * 100) : 0}%`, height: 2, backgroundColor: C.accent }}/></View></View>}
    <Sheet visible={picker === 'audio'} title="AUDIO LANGUAGE" onClose={() => setPicker(null)}>{audioSwitching && <ActivityIndicator color={C.accent}/>}<View pointerEvents={audioSwitching ? 'none' : 'auto'}>{audioChoices.length ? <ChoiceList choices={audioChoices.map(x => ({ key: x.key, label: x.label }))} selected={audioLanguage} onPick={key => { const choice = audioChoices.find(x => x.key === key); if (choice) void selectAudio(choice); }}/>:<Text style={styles.emptySheet}>Audio language options unavailable. This player has not exposed selectable tracks.</Text>}</View></Sheet>
    <Sheet visible={picker === 'subtitles'} title="SUBTITLES" onClose={() => setPicker(null)}><ChoiceList choices={subtitleChoices.map(x => ({ key: x.key, label: x.label }))} selected={subtitleLanguage} onPick={key => { const choice = subtitleChoices.find(x => x.key === key); if (choice) void selectSubtitle(choice); }}/></Sheet>
    <Sheet visible={picker === 'settings'} title="PLAYBACK SETTINGS" onClose={() => setPicker(null)}>
      <ScrollView style={{ maxHeight: 490 }} showsVerticalScrollIndicator={false}>
        <Pressable accessibilityRole="button" onPress={showAudio} style={styles.choice}><Text style={styles.choiceText}>Audio language</Text><Text style={styles.choiceDetail}>{audioLabel}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setPicker('subtitles')} style={styles.choice}><Text style={styles.choiceText}>Subtitles</Text><Text style={styles.choiceDetail}>{subtitleLabel}</Text></Pressable>
        <Text style={styles.settingHeading}>Volume</Text>
        <View style={styles.speedGrid}>{[0, .25, .5, .75, 1].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`Volume ${Math.round(value * 100)} percent`} onPress={() => { player.volume = value; setVolume(value); }} style={[styles.speedOption, volume === value && styles.speedActive]}><Text style={[styles.speedText, volume === value && styles.speedTextActive]}>{Math.round(value * 100)}%</Text></Pressable>)}</View>
        {brightness.value !== null && <><Text style={styles.settingHeading}>Brightness</Text><View style={styles.speedGrid}>{[.2, .5, .8, 1].map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`Brightness ${Math.round(value * 100)} percent`} onPress={() => brightness.change(value)} style={[styles.speedOption, brightness.value === value && styles.speedActive]}><Text style={[styles.speedText, brightness.value === value && styles.speedTextActive]}>{Math.round(value * 100)}%</Text></Pressable>)}</View></>}
        <Text style={styles.settingHeading}>Playback speed</Text>
        <View style={styles.speedGrid}>{SPEEDS.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: speed === value }} onPress={() => void chooseSpeed(String(value))} style={[styles.speedOption, speed === value && styles.speedActive]}><Text style={[styles.speedText, speed === value && styles.speedTextActive]}>{value}×</Text></Pressable>)}</View>
        <Text style={styles.settingHeading}>Quality</Text>
        {qualityChoices.length > 1 ? <ChoiceList choices={qualityChoices} selected={selectedQuality || stream.selectedVariant || 'auto'} onPick={chooseQuality}/> : <Text style={styles.emptySheet}>Quality is selected automatically by this source.</Text>}
        <Text style={styles.settingHeading}>Picture</Text>
        <View style={styles.speedGrid}>{([{ key: 'contain', label: 'Fit' }, { key: 'cover', label: 'Fill' }, { key: 'fill', label: 'Stretch' }] as const).map(item => <Pressable key={item.key} accessibilityRole="button" onPress={() => setScale(item.key)} style={[styles.speedOption, scale === item.key && styles.speedActive]}><Text style={[styles.speedText, scale === item.key && styles.speedTextActive]}>{item.label}</Text></Pressable>)}</View>
        {pipSupported && <Pressable accessibilityRole="button" onPress={() => { setPicker(null); void enterPip(); }} style={styles.choice}><Text style={styles.choiceText}>Picture in picture</Text><Ionicons name="albums-outline" size={20} color={C.text}/></Pressable>}
        <Pressable accessibilityRole="button" onPress={() => { setLocked(true); setPicker(null); }} style={styles.choice}><Text style={styles.choiceText}>Lock screen controls</Text><Ionicons name="lock-closed-outline" size={20} color={C.text}/></Pressable>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: autoplay }} onPress={() => onAutoplayChange(!autoplay)} style={styles.settingToggle}><Text style={styles.choiceText}>Autoplay next episode</Text><Ionicons name={autoplay ? 'toggle' : 'toggle-outline'} size={28} color={autoplay ? C.accent : C.muted}/></Pressable>
        <Text style={styles.settingHeading}>Sleep timer</Text>
        <View style={styles.speedGrid}>{[0, 15, 30, 60].map(value => <Pressable key={value} accessibilityRole="button" onPress={() => setSleep(value)} style={[styles.speedOption, sleepMinutes === value && styles.speedActive]}><Text style={[styles.speedText, sleepMinutes === value && styles.speedTextActive]}>{value ? `${value} min` : 'Off'}</Text></Pressable>)}</View>
      </ScrollView>
    </Sheet>
  </View>;
}

export default function Watch({ api, playback, onClose, progress, onProgress, mini, onMini, onSelectEpisode, saved, onToggleSaved, onInfo, onSelectTitle }: Props) {
  const [movie, setMovie] = useState(playback.movie);
  const [stream, setStream] = useState<Stream | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [requestedQuality, setRequestedQuality] = useState('');
  const [audioLabel, setAudioLabel] = useState('Audio language');
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [episodeError, setEpisodeError] = useState('');
  const [resumeOverride, setResumeOverride] = useState<{ season: number; episode: number; seconds: number } | null>(null);
  const [autoplayNext, setAutoplayNext] = useState<Playback | null>(null);
  const [countdown, setCountdown] = useState(5);
  const [autoplay, setAutoplay] = useState(true);
  const fallbackPosition = useRef(progress?.season === playback.season && progress.episode === playback.episode ? progress.seconds : 0);
  const audioControl = useRef({ open: () => Alert.alert('Audio language options unavailable'), position: () => fallbackPosition.current });
  const landscape = useLandscape(!mini);
  const subjectId = movie.id;
  const registerAudio = useCallback((open: () => void, label: string, position: () => number) => { if (label) { audioControl.current = { open, position }; setAudioLabel(label); } else audioControl.current = { open: () => Alert.alert('Audio language options unavailable'), position: () => fallbackPosition.current }; }, []);
  const resume = resumeOverride?.season === playback.season && resumeOverride.episode === playback.episode ? resumeOverride.seconds : progress?.season === playback.season && progress.episode === playback.episode ? progress.seconds : 0;

  useEffect(() => { const c = new AbortController(); api.detail(playback.movie.id, c.signal).then(value => { if (!c.signal.aborted) setMovie(value); }).catch(() => {}); return () => c.abort(); }, [api, playback.movie.id]);
  useEffect(() => { AsyncStorage.getItem(AUTOPLAY_PREF).then(value => setAutoplay(value !== 'false')).catch(() => {}); }, []);
  useEffect(() => {
    const c = new AbortController(); setStream(null); setError('');
    api.stream(subjectId, playback.season, playback.episode, requestedQuality, c.signal).then(value => {
      if (Platform.OS === 'ios' && /\.mpd(?:\?|$)/i.test(value.url)) throw new Error('This device needs an HLS or MP4 source for this title.');
      if (!c.signal.aborted) setStream(value);
    }).catch(reason => { if (!c.signal.aborted) setError(reason instanceof Error ? reason.message : 'The source is unavailable.'); });
    return () => c.abort();
  }, [api, subjectId, playback.season, playback.episode, requestedQuality, reload]);
  useEffect(() => {
    if (!movie.series) return;
    const c = new AbortController(); setEpisodeError('');
    api.episodes(subjectId, c.signal).then(value => { if (!c.signal.aborted) setSeasons(value); }).catch(() => { if (!c.signal.aborted) setEpisodeError('Episode listings could not load.'); });
    return () => c.abort();
  }, [api, subjectId, movie.series]);
  useEffect(() => () => { if (Platform.OS !== 'web') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {}); }, []);

  const ended = useCallback((shouldAutoplay: boolean) => {
    if (!shouldAutoplay) return;
    const current = seasons.find(item => Number(item.seasonNumber) === playback.season);
    const index = current?.episodes.findIndex(item => Number(item.episodeNumber) === playback.episode) ?? -1;
    const following = index >= 0 ? current?.episodes[index + 1] : undefined;
    const followingSeason = seasons.filter(item => Number(item.seasonNumber) > playback.season && item.episodes.length).sort((a, b) => Number(a.seasonNumber) - Number(b.seasonNumber))[0];
    const next = following ? { movie, season: playback.season, episode: Number(following.episodeNumber) } : followingSeason ? { movie, season: Number(followingSeason.seasonNumber), episode: Number(followingSeason.episodes[0].episodeNumber) } : null;
    if (next) { setAutoplayNext(next); setCountdown(5); }
  }, [movie, playback.season, playback.episode, seasons]);
  useEffect(() => {
    if (!autoplayNext) return;
    const timer = setTimeout(() => { if (countdown <= 1) { onSelectEpisode(autoplayNext); setAutoplayNext(null); } else setCountdown(value => value - 1); }, 1000);
    return () => clearTimeout(timer);
  }, [autoplayNext, countdown, onSelectEpisode]);
  function preservePosition(position = audioControl.current.position()) { setResumeOverride({ season: playback.season, episode: playback.episode, seconds: Math.max(0, Number.isFinite(position) ? position : fallbackPosition.current) }); }
  function openAudio() { audioControl.current.open(); }
  function changeQuality(quality: string, position: number) { preservePosition(position); setRequestedQuality(quality); }
  function record(value: Progress) { fallbackPosition.current = value.seconds; onProgress(value); }
  return <SafeAreaView edges={mini || landscape ? [] : ['top']} style={styles.screen}>
    <StatusBar hidden={landscape}/><NavigationBar hidden={landscape} style="light"/>
    {!mini && !landscape && <PlayerHeader onClose={onClose}/>}
    <View style={landscape ? styles.fullscreenPlayerWrap : mini ? styles.miniStage : styles.playerWrap}>
      {error ? <View style={styles.failure}><Ionicons name="cloud-offline-outline" color={C.accent} size={27}/><Text style={styles.errorTitle}>Playback unavailable</Text><Text style={styles.errorText}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setReload(value => value + 1)} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View> : stream ? <NativePlayer key={`${playback.movie.id}:${playback.season}:${playback.episode}:${stream.url}`} stream={stream} playback={{ ...playback, movie }} resume={resume} onProgress={record} landscape={landscape} mini={mini} onMini={onMini} onClose={onClose} onRetry={() => setReload(value => value + 1)} onEnded={ended} autoplay={autoplay} onAutoplayChange={value => { setAutoplay(value); void AsyncStorage.setItem(AUTOPLAY_PREF, String(value)).catch(() => {}); }} selectedQuality={requestedQuality} onQuality={changeQuality} registerAudioControl={registerAudio}/> : <View style={styles.playerLoading}><ActivityIndicator color={C.accent}/></View>}
    </View>
    {!mini && !landscape && <PlayerDetails key={movie.id} api={api} movie={movie} seasons={seasons} season={playback.season} episode={playback.episode} episodeError={episodeError} saved={saved} onToggleSaved={onToggleSaved} onInfo={onInfo} onSelectTitle={onSelectTitle} onSelectEpisode={(season, episode) => onSelectEpisode({ movie, season, episode })} onAudio={openAudio} onMini={onMini} audioLabel={audioLabel === 'Audio' ? 'Audio language' : audioLabel}/>}
    {!!autoplayNext && !mini && <View style={styles.nextOverlay}><View style={styles.nextCard}><Text style={styles.nextEyebrow}>UP NEXT</Text><Text style={styles.nextTitle}>Episode {autoplayNext.episode}</Text><Text style={styles.nextCaption}>Starting in {countdown} seconds</Text><View style={styles.nextActions}><Pressable accessibilityRole="button" onPress={() => setAutoplayNext(null)} style={styles.cancelNext}><Text style={styles.cancelText}>Cancel</Text></Pressable><Pressable accessibilityRole="button" onPress={() => { onSelectEpisode(autoplayNext); setAutoplayNext(null); }} style={styles.playNext}><Ionicons name="play" size={16} color="#11131A"/><Text style={styles.playNextText}>Play now</Text></Pressable></View></View></View>}
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#101010' },
  playerWrap: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', flexShrink: 0 },
  fullscreenPlayerWrap: { flex: 1, width: '100%', backgroundColor: '#000' }, miniStage: { flex: 1, width: '100%', height: '100%', backgroundColor: '#000' },
  stage: { flex: 1, width: '100%', backgroundColor: '#000', overflow: 'hidden' }, stageLandscape: { flex: 1, width: '100%', height: '100%' }, stageMini: { flex: 1, width: '100%', height: '100%' },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' }, topShade: { position: 'absolute', top: 0, left: 0, right: 0, height: '30%' }, bottomShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '30%' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingTop: 6 }, roundControl: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#241B3399', alignItems: 'center', justifyContent: 'center' }, controlPressed: { opacity: .65, transform: [{ scale: .95 }] }, topTitle: { color: '#FFF', fontSize: 13, fontWeight: '700' },
  middleRow: { minHeight: 56, flexDirection: 'row', gap: 22, alignItems: 'center', justifyContent: 'center' }, mainPlay: { width: 56, height: 56, borderRadius: 22, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  bottomRow: { paddingHorizontal: 10, paddingBottom: 2, backgroundColor: '#151020BB' }, progressRow: { flexDirection: 'row', alignItems: 'center', gap: 5 }, seekTouch: { height: 22, justifyContent: 'center' }, seekTrack: { height: 3, borderRadius: 2, backgroundColor: '#5F5F5F', justifyContent: 'center' }, seekBuffered: { position: 'absolute', height: 3, borderRadius: 2, backgroundColor: '#B1B1B1' }, seekFill: { height: 3, borderRadius: 2 }, seekThumb: { position: 'absolute', width: 9, height: 9, borderRadius: 5, marginLeft: -4.5, backgroundColor: '#FFF' }, time: { color: '#FFF', fontSize: 10, minWidth: 70, textAlign: 'center', fontVariant: ['tabular-nums'] },
  loading: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#0008' }, loadingMark: { width: 41, height: 41, borderRadius: 15, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, playerLoading: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 10 },
  playError: { ...StyleSheet.absoluteFill, backgroundColor: '#101010F2', alignItems: 'center', justifyContent: 'center', padding: 18, gap: 7 }, failure: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 17, gap: 7, backgroundColor: '#101010' }, errorTitle: { color: C.text, fontSize: 15, fontWeight: '800', textAlign: 'center' }, errorText: { color: C.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' }, retry: { backgroundColor: C.accent, borderRadius: 22, paddingVertical: 9, paddingHorizontal: 17, marginTop: 4 }, retryText: { color: '#101010', fontWeight: '800', fontSize: 12 },
  gestureHint: { position: 'absolute', alignSelf: 'center', top: '38%', minWidth: 100, paddingHorizontal: 16, paddingVertical: 12, gap: 7, borderRadius: 14, backgroundColor: '#151515E8', alignItems: 'center' }, gestureText: { color: '#FFF', fontSize: 12, fontWeight: '700' }, lockUnlock: { position: 'absolute', top: 12, right: 13, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: '#090A0DCC' }, toast: { position: 'absolute', bottom: 48, alignSelf: 'center', maxWidth: '88%', paddingHorizontal: 15, paddingVertical: 10, backgroundColor: '#292929', borderRadius: 20 }, toastText: { color: C.text, fontSize: 12, textAlign: 'center' },
  miniControls: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center' }, miniPlay: { backgroundColor: '#0009', borderRadius: 24, padding: 10 }, miniProgress: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 2, backgroundColor: '#FFFFFF55' },
  sheetShade: { flex: 1, backgroundColor: '#000A', justifyContent: 'flex-end' }, sheet: { maxHeight: '78%', backgroundColor: '#191919', paddingHorizontal: 21, paddingBottom: 28, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderColor: '#333', borderWidth: 1 }, sheetHandle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 3, backgroundColor: '#606060', marginTop: 10, marginBottom: 12 }, sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }, sheetTitle: { color: C.text, fontSize: 11, letterSpacing: 1.7, fontWeight: '900' }, iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  choice: { minHeight: 51, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#FFFFFF18', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, choiceText: { color: C.text, fontSize: 13, fontWeight: '600' }, choiceDetail: { color: C.muted, fontSize: 10, marginTop: 4 }, emptySheet: { color: C.muted, fontSize: 12, lineHeight: 18, paddingVertical: 13 }, settingHeading: { color: '#BBB', fontSize: 9, fontWeight: '800', letterSpacing: 1.3, marginTop: 14, marginBottom: 9 }, speedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, speedOption: { minWidth: 62, minHeight: 44, paddingHorizontal: 11, borderRadius: 14, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }, speedActive: { backgroundColor: C.accent, borderColor: C.accent }, speedText: { color: C.text, fontSize: 11, fontWeight: '700' }, speedTextActive: { color: '#101010' }, settingToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: '#FFFFFF15' },
  nextOverlay: { ...StyleSheet.absoluteFill, zIndex: 20, backgroundColor: '#0009', justifyContent: 'flex-end', padding: 18 }, nextCard: { backgroundColor: '#191919', borderWidth: 1, borderColor: '#FFFFFF20', borderRadius: 20, padding: 19, marginBottom: 12 }, nextEyebrow: { color: C.accent, fontSize: 9, fontWeight: '900', letterSpacing: 2 }, nextTitle: { color: C.text, fontSize: 19, fontWeight: '800', marginTop: 7 }, nextCaption: { color: C.muted, fontSize: 12, marginTop: 4 }, nextActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 16 }, cancelNext: { paddingHorizontal: 16, paddingVertical: 11 }, cancelText: { color: C.text, fontSize: 12, fontWeight: '700' }, playNext: { flexDirection: 'row', gap: 5, alignItems: 'center', backgroundColor: C.accent, paddingHorizontal: 15, paddingVertical: 11, borderRadius: 19 }, playNextText: { color: '#101010', fontWeight: '800', fontSize: 12 },
});
