import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Modal, PanResponder, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import * as ScreenOrientation from 'expo-screen-orientation';
import { NavigationBar } from 'expo-navigation-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { VideoView, useVideoPlayer, type AudioTrack, type SubtitleTrack } from 'expo-video';
import { Api } from './api';
import type { Movie, Season, Stream } from './catalog';
import { colors as C } from './theme';
import { useLandscape } from './useLandscape';

type Playback = { movie: Movie; season: number; episode: number };
type Progress = Playback & { seconds: number; event?: string };
type Props = {
  api: Api; playback: Playback; onClose: () => void; progress?: Progress; onProgress: (p: Progress) => void;
  mini: boolean; onMini: () => void; onSelectEpisode: (p: Playback) => void;
};
type TrackChoice = { key: string; label: string; track: AudioTrack | SubtitleTrack | null };
type ScaleMode = 'contain' | 'cover';
const AUDIO_PREF = 'cinewave:audio-language';
const SUBTITLE_PREF = 'cinewave:subtitle-language';

function languageName(track: AudioTrack | SubtitleTrack, index: number) {
  if (track.label?.trim()) return track.label.trim();
  const code = track.language?.split(/[-_]/)[0]?.toLowerCase();
  const known: Record<string, string> = { ar:'Arabic', de:'German', en:'English', es:'Spanish', fr:'French', hi:'Hindi', it:'Italian', ja:'Japanese', ko:'Korean', pt:'Portuguese', ru:'Russian', ta:'Tamil', te:'Telugu', tr:'Turkish', ur:'Urdu', zh:'Chinese' };
  return (code && known[code]) || track.language || `Track ${index + 1}`;
}
function clock(seconds: number) { if (!Number.isFinite(seconds) || seconds < 0) return '0:00'; const n=Math.floor(seconds); return `${Math.floor(n/60)}:${String(n%60).padStart(2,'0')}`; }

function TrackPicker({ visible, title, choices, selected, searchable, unavailableText, onPick, onClose }: {
  visible: boolean; title: string; choices: TrackChoice[]; selected: string; searchable?: boolean; unavailableText: string;
  onPick: (choice: TrackChoice) => void; onClose: () => void;
}) {
  const [query,setQuery]=useState('');
  useEffect(()=>{if(!visible)setQuery('');},[visible]);
  const shown=choices.filter(item=>!query||item.label.toLowerCase().includes(query.toLowerCase()));
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.modalShade} onPress={onClose}><Pressable style={styles.picker} onPress={event=>event.stopPropagation()}>
      <View style={styles.pickerHeader}><Text style={styles.pickerTitle}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close language menu" onPress={onClose} style={styles.smallIcon}><Ionicons name="close" color={C.text} size={20}/></Pressable></View>
      {searchable && <TextInput accessibilityLabel="Search subtitle languages" placeholder="Search languages" placeholderTextColor={C.muted} value={query} onChangeText={setQuery} style={styles.search} />}
      {!choices.length ? <Text style={styles.unavailable}>{unavailableText}</Text> : <ScrollView style={{maxHeight:260}} keyboardShouldPersistTaps="handled">{shown.map(item=><Pressable key={item.key} accessibilityRole="button" accessibilityState={{selected:item.key===selected}} onPress={()=>onPick(item)} style={styles.trackChoice}><Text style={[styles.trackLabel,item.key===selected&&{color:C.accent}]}>{item.label}</Text>{item.key===selected&&<Ionicons name="checkmark" color={C.accent} size={18}/>}</Pressable>)}</ScrollView>}
    </Pressable></Pressable>
  </Modal>;
}

function SettingsPicker({ visible, scaleMode, onScaleMode, onClose }: { visible: boolean; scaleMode: ScaleMode; onScaleMode: (mode: ScaleMode) => void; onClose: () => void }) {
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.modalShade} onPress={onClose}><Pressable style={styles.picker} onPress={event => event.stopPropagation()}>
      <View style={styles.pickerHeader}><Text style={styles.pickerTitle}>PLAYER SETTINGS</Text><Pressable accessibilityRole="button" accessibilityLabel="Close player settings" onPress={onClose} style={styles.smallIcon}><Ionicons name="close" color={C.text} size={20}/></Pressable></View>
      <Text style={styles.settingsLabel}>VIDEO SCALING</Text>
      <View style={styles.scaleChoices}>{(['contain', 'cover'] as const).map(mode => <Pressable key={mode} accessibilityRole="button" accessibilityState={{ selected: scaleMode === mode }} onPress={() => onScaleMode(mode)} style={[styles.scaleChoice, scaleMode === mode && styles.scaleChoiceSelected]}><Text style={[styles.scaleChoiceText, scaleMode === mode && { color: C.bg }]}>{mode === 'contain' ? 'Fit' : 'Fill'}</Text></Pressable>)}</View>
      <Text style={styles.scaleHelp}>{scaleMode === 'contain' ? 'Show the full frame without cropping.' : 'Fill the player; the edges may crop.'}</Text>
    </Pressable></Pressable>
  </Modal>;
}

function SeekBar({ current, duration, onSeek }: { current: number; duration: number; onSeek: (second:number)=>void }) {
  const width=useRef(1); const startValue=useRef(0); const [preview,setPreview]=useState<number|null>(null);
  const value=preview??current; const progress=duration>0?Math.max(0,Math.min(1,value/duration)):0;
  const pan=useMemo(()=>PanResponder.create({
    onStartShouldSetPanResponder:()=>true,
    onMoveShouldSetPanResponder:()=>true,
    onPanResponderGrant:event=>{startValue.current=Math.max(0,Math.min(duration,(event.nativeEvent.locationX/Math.max(1,width.current))*duration));setPreview(startValue.current);},
    onPanResponderMove:(_event,gesture)=>{setPreview(Math.max(0,Math.min(duration,startValue.current+(gesture.dx/Math.max(1,width.current))*duration)));},
    onPanResponderRelease:(_event,gesture)=>{const second=Math.max(0,Math.min(duration,startValue.current+(gesture.dx/Math.max(1,width.current))*duration));setPreview(null);onSeek(second);},
    onPanResponderTerminate:()=>setPreview(null),
  }),[current,duration,onSeek]);
  return <View onLayout={event=>{width.current=event.nativeEvent.layout.width;}} style={styles.seekTouch} {...pan.panHandlers}>
    <View style={styles.seekTrack}><View style={[styles.seekFill,{width:`${progress*100}%`}]}/><View style={[styles.seekThumb,{left:`${progress*100}%`}]}/></View>
  </View>;
}

function Player({ stream, playback, resume, record, mini, landscape, onMini, onClose, onRetry }: { stream: Stream; playback: Playback; resume: number; record: (p:Progress)=>void; mini:boolean; landscape:boolean; onMini:()=>void; onClose:()=>void; onRetry:()=>void }) {
  const last=useRef(resume); const callback=useRef(record); callback.current=record;
  const videoView=useRef<VideoView>(null);
  const player=useVideoPlayer({uri:stream.url,headers:stream.cookie?{Cookie:stream.cookie}:undefined,contentType:stream.isHls?'hls':/\.mpd(?:\?|$)/i.test(stream.url)?'dash':'auto',metadata:{title:playback.movie.title,artist:'Cinewave'}},p=>{p.timeUpdateEventInterval=.25;p.staysActiveInBackground=true;p.play();});
  const {status,error}=useEvent(player,'statusChange',{status:player.status});
  const {isPlaying}=useEvent(player,'playingChange',{isPlaying:player.playing});
  const [current,setCurrent]=useState(resume); const [audioTracks,setAudioTracks]=useState<AudioTrack[]>(player.availableAudioTracks); const [subtitleTracks,setSubtitleTracks]=useState<SubtitleTrack[]>(player.availableSubtitleTracks);
  const [audioResolved,setAudioResolved]=useState(false); const [audioLanguage,setAudioLanguage]=useState(''); const [subtitleLanguage,setSubtitleLanguage]=useState('off'); const [picker,setPicker]=useState<'audio'|'subtitles'|'settings'|null>(null); const [pipBusy,setPipBusy]=useState(false); const [controls,setControls]=useState(true); const [scaleMode,setScaleMode]=useState<ScaleMode>('contain'); const [toast,setToast]=useState('');
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null); const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const showControls=useCallback(()=>{setControls(true);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{if(player.playing)setControls(false);},3000);},[player]);
  useEffect(()=>{showControls();return()=>{if(timer.current)clearTimeout(timer.current);};},[showControls]);
  useEffect(()=>{
    const sub=player.addListener('sourceLoad',async({availableAudioTracks,availableSubtitleTracks})=>{
      setAudioTracks(availableAudioTracks);setSubtitleTracks(availableSubtitleTracks);setAudioResolved(true);
      const [preferredAudio,preferredSubtitle]=await Promise.all([AsyncStorage.getItem(AUDIO_PREF).catch(()=>null),AsyncStorage.getItem(SUBTITLE_PREF).catch(()=>null)]);
      const audio=availableAudioTracks.find(track=>track.language===preferredAudio)||availableAudioTracks.find(track=>track.isDefault)||null;
      const captions=preferredSubtitle&&preferredSubtitle!=='off'?availableSubtitleTracks.find(track=>track.language===preferredSubtitle)||null:null;
      if(audio){player.audioTrack=audio;setAudioLanguage(audio.language||audio.label||'');}
      if(preferredSubtitle==='off'||(preferredSubtitle&&!captions)){player.subtitleTrack=null;setSubtitleLanguage('off');}
      else if(captions){player.subtitleTrack=captions;setSubtitleLanguage(captions.language||captions.label||'');}
    });
    const audioChange=player.addListener('audioTrackChange',({audioTrack})=>setAudioLanguage(audioTrack?.language||audioTrack?.label||''));
    const subtitleChange=player.addListener('subtitleTrackChange',({subtitleTrack})=>setSubtitleLanguage(subtitleTrack?.language||subtitleTrack?.label||'off'));
    const playingChange=player.addListener('playingChange',({isPlaying:playing})=>{if(!playing)callback.current({...playback,seconds:player.currentTime,event:'pause'});});
    const statusChange=player.addListener('statusChange',({status:nextStatus})=>{if(nextStatus==='readyToPlay'){setAudioTracks(player.availableAudioTracks);setSubtitleTracks(player.availableSubtitleTracks);setAudioResolved(true);}});
    const time=player.addListener('timeUpdate',({currentTime})=>{setCurrent(currentTime);if(Math.abs(currentTime-last.current)>=5){last.current=currentTime;callback.current({...playback,seconds:currentTime});}});
    const ended=player.addListener('playToEnd',()=>callback.current({...playback,seconds:player.duration,event:'ended'}));
    return()=>{sub.remove();audioChange.remove();subtitleChange.remove();playingChange.remove();statusChange.remove();time.remove();ended.remove();};
  },[player,playback]);
  useEffect(()=>()=>{if(toastTimer.current)clearTimeout(toastTimer.current);},[]);
  useEffect(()=>{if(player.status==='readyToPlay'&&resume>0&&Math.abs(player.currentTime-resume)>2)player.currentTime=resume;},[player,resume]);
  async function toggleFullscreen(){try{await ScreenOrientation.lockAsync(landscape?ScreenOrientation.OrientationLock.PORTRAIT_UP:ScreenOrientation.OrientationLock.LANDSCAPE);}catch{Alert.alert('Fullscreen unavailable','This device could not change orientation.');}}
  async function selectAudio(choice:TrackChoice){if(!choice.track)return;const position=player.currentTime;player.audioTrack=choice.track as AudioTrack;setAudioLanguage(choice.track.language||choice.track.label||'');await AsyncStorage.setItem(AUDIO_PREF,choice.track.language||'').catch(()=>{});setTimeout(()=>{if(Math.abs(player.currentTime-position)>1)player.currentTime=position;},120);setPicker(null);showControls();}
  async function selectSubtitle(choice:TrackChoice){player.subtitleTrack=choice.track as SubtitleTrack|null;setSubtitleLanguage(choice.key);await AsyncStorage.setItem(SUBTITLE_PREF,choice.key).catch(()=>{});setPicker(null);showControls();}
  async function enterPip(){setPipBusy(true);try{await videoView.current?.startPictureInPicture();}catch{Alert.alert('Picture-in-picture unavailable','This device or playback source cannot enter picture-in-picture.');}finally{setPipBusy(false);}}
  function showToast(message:string){setToast(message);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(''),2200);}
  function openAudioOptions(){showControls();if(audioChoices.length>1)setPicker('audio');else showToast(audioResolved?'No dubbed audio available for this title.':'Audio language options unavailable');}
  const audioChoices:TrackChoice[]=[...new Map(audioTracks.map((track,index)=>{const label=languageName(track,index);return [(track.language||label).toLowerCase(),{key:track.language||track.id||String(index),label,track} as TrackChoice];})).values()];
  const subtitleChoices:TrackChoice[]=[{key:'off',label:'Off',track:null},...new Map(subtitleTracks.map((track,index)=>{const label=languageName(track,index);return [(track.language||label).toLowerCase(),{key:track.language||track.id||String(index),label,track} as TrackChoice];})).values()];
  const audioButtonLabel=audioChoices.find(choice=>choice.key===audioLanguage||choice.track?.language===audioLanguage)?.label||audioLanguage||'Audio';
  const subtitleButtonLabel=subtitleLanguage==='off'?'CC':subtitleChoices.find(choice=>choice.key===subtitleLanguage||choice.track?.language===subtitleLanguage)?.label||'Subs';
  const duration=player.duration||stream.duration||0;
  const showTrackPicker=picker==='audio'||picker==='subtitles';
  const trackPicker=<TrackPicker visible={showTrackPicker} title={picker==='audio'?'AUDIO LANGUAGE':'SUBTITLES'} choices={picker==='audio'?audioChoices:subtitleChoices} selected={picker==='audio'?audioLanguage:subtitleLanguage} searchable={picker==='subtitles'} unavailableText="Subtitles unavailable for this title." onPick={picker==='audio'?selectAudio:selectSubtitle} onClose={()=>setPicker(null)}/>;
  return <View style={[styles.videoFrame,landscape&&styles.fullscreenFrame,mini&&styles.miniFrame]}>
    <VideoView ref={videoView} player={player} style={StyleSheet.absoluteFill} nativeControls={false} contentFit={scaleMode} surfaceType="textureView" allowsPictureInPicture startsPictureInPictureAutomatically={Platform.OS==='android'&&!landscape} onPictureInPictureStart={()=>setControls(false)} onPictureInPictureStop={()=>showControls()} />
    {!!error&&status==='error'&&<View accessibilityRole="alert" style={styles.videoError}><Ionicons name="alert-circle-outline" size={24} color={C.accent}/><Text style={styles.videoErrorText}>{error.message||'Your device could not play this stream.'}</Text><Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryButton}><Text style={styles.retryText}>Retry playback</Text></Pressable></View>}
    {status==='loading'&&<View pointerEvents="none" style={styles.nativeLoading}><ActivityIndicator color={C.accent}/></View>}
    <Pressable accessibilityRole="button" accessibilityLabel="Show playback controls" style={StyleSheet.absoluteFill} onPress={showControls}/>
    {controls&&!mini&&<View pointerEvents="box-none" style={styles.controls}>
      <LinearGradient pointerEvents="none" colors={['#000A','#0002','transparent']} style={styles.topShade}/>
      <LinearGradient pointerEvents="none" colors={['transparent','#0005','#000D']} style={styles.bottomShade}/>
      <View style={styles.topControls}><Pressable accessibilityLabel="Back from player" accessibilityRole="button" onPress={onClose} style={styles.controlIcon}><Ionicons name="arrow-back" color="#fff" size={23}/></Pressable><View style={{flex:1}}><Text numberOfLines={1} style={styles.videoTitle}>{playback.movie.title}</Text><Text style={styles.videoSubtitle}>{playback.movie.series?`S${String(playback.season).padStart(2,'0')} · E${String(playback.episode).padStart(2,'0')}`:'NOW PLAYING'}</Text></View><Pressable accessibilityLabel="Player settings" accessibilityRole="button" onPress={()=>setPicker('settings')} style={styles.controlIcon}><Ionicons name="settings-outline" color="#fff" size={19}/></Pressable><Pressable accessibilityLabel="Minimize player" accessibilityRole="button" onPress={onMini} style={styles.controlIcon}><Ionicons name="chevron-down" color="#fff" size={23}/></Pressable><Pressable accessibilityLabel="Picture in picture" accessibilityRole="button" disabled={pipBusy||landscape} onPress={enterPip} style={[styles.controlIcon,(pipBusy||landscape)&&{opacity:.45}]}><Ionicons name="tv-outline" color="#fff" size={21}/></Pressable></View>
      <View style={styles.centerControls}><Pressable accessibilityLabel="Rewind 10 seconds" accessibilityRole="button" onPress={()=>{player.seekBy(-10);showControls();}} style={styles.transport}><Ionicons name="play-back" color="#fff" size={25}/><Text style={styles.seconds}>10</Text></Pressable><Pressable accessibilityLabel={isPlaying?'Pause':'Play'} accessibilityRole="button" onPress={()=>{isPlaying?player.pause():player.play();showControls();}} style={styles.playButton}><Ionicons name={isPlaying?'pause':'play'} color="#fff" size={31}/></Pressable><Pressable accessibilityLabel="Forward 10 seconds" accessibilityRole="button" onPress={()=>{player.seekBy(10);showControls();}} style={styles.transport}><Ionicons name="play-forward" color="#fff" size={25}/><Text style={styles.seconds}>10</Text></Pressable></View>
      <View style={styles.bottomControls}><View style={styles.timeline}><SeekBar current={current} duration={duration} onSeek={value=>{player.currentTime=value;setCurrent(value);showControls();}}/><Text style={styles.timeText}>{clock(current)} / {clock(duration)}</Text><Pressable accessibilityLabel="Audio language" accessibilityRole="button" onPress={openAudioOptions} style={styles.languageButton}><Ionicons name="volume-high-outline" color="#fff" size={17}/><Text style={styles.languageButtonText}>{audioButtonLabel}</Text></Pressable><Pressable accessibilityLabel="Subtitles" accessibilityRole="button" onPress={()=>{setPicker('subtitles');showControls();}} style={styles.languageButton}><Ionicons name="chatbox-ellipses-outline" color="#fff" size={17}/><Text style={styles.languageButtonText}>{subtitleButtonLabel}</Text></Pressable><Pressable accessibilityLabel={landscape?'Exit fullscreen':'Fullscreen'} accessibilityRole="button" onPress={toggleFullscreen} style={styles.controlIcon}><Ionicons name={landscape?'contract-outline':'expand-outline'} color="#fff" size={22}/></Pressable></View></View>
    </View>}
    {!!toast&&controls&&!mini&&<View pointerEvents="none" style={styles.audioToast}><Text style={styles.audioToastText}>{toast}</Text></View>}
    {mini&&<View pointerEvents="box-none" style={styles.miniControls}><Pressable accessibilityLabel={isPlaying?'Pause':'Play'} accessibilityRole="button" onPress={()=>isPlaying?player.pause():player.play()} style={styles.miniPlay}><Ionicons name={isPlaying?'pause':'play'} color="#fff" size={24}/></Pressable><View style={styles.miniProgress}><View style={{width:`${duration?Math.min(100,current/duration*100):0}%`,height:2,backgroundColor:C.accent}}/></View></View>}
    {trackPicker}<SettingsPicker visible={picker==='settings'} scaleMode={scaleMode} onScaleMode={mode=>{setScaleMode(mode);setPicker(null);showControls();}} onClose={()=>setPicker(null)}/>
  </View>;
}

export default function Watch({api,playback,onClose,progress,onProgress,mini,onMini,onSelectEpisode}:Props){
  const [stream,setStream]=useState<Stream|null>(null);const [error,setError]=useState('');const [quality,setQuality]=useState('720p');const [reload,setReload]=useState(0);const [reconnect,setReconnect]=useState(false);const [seasons,setSeasons]=useState<Season[]>([]);const [episodeError,setEpisodeError]=useState('');
  const resume=progress?.season===playback.season&&progress.episode===playback.episode?progress.seconds:0;
  useEffect(()=>{const c=new AbortController();setStream(null);setError('');(async()=>{if(reconnect)await api.connect();if(c.signal.aborted)return;const result=await api.stream(playback.movie.id,playback.season,playback.episode,quality,c.signal);if(Platform.OS==='ios'&&/\.mpd(?:\?|$)/i.test(result.url))throw new Error('This device needs an HLS or MP4 source for this title.');if(!c.signal.aborted)setStream(result);})().catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:'The source is unavailable.');});return()=>c.abort();},[api,playback.movie.id,playback.season,playback.episode,quality,reload,reconnect]);
  useEffect(()=>{if(!playback.movie.series)return;const c=new AbortController();setEpisodeError('');api.episodes(playback.movie.id,c.signal).then(setSeasons).catch(e=>{if(!c.signal.aborted)setEpisodeError(e instanceof Error?e.message:'Episodes are unavailable.');});return()=>c.abort();},[api,playback.movie.id,playback.movie.series]);
  useEffect(()=>{return()=>{ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(()=>{});};},[playback.movie.id]);
  const landscape=useLandscape(!mini);
  function record(p:Progress){onProgress(p);}
  const selected=seasons.find(item=>Number(item.seasonNumber)===playback.season);
  return <SafeAreaView edges={mini||landscape?[]:undefined} style={[styles.screen,mini&&styles.miniRoot]}><StatusBar hidden={landscape}/><NavigationBar hidden={landscape} style="light"/>
    {!mini&&!landscape&&<View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={onClose} style={styles.controlIcon}><Ionicons name="arrow-back" size={22} color={C.text}/></Pressable><Text numberOfLines={1} style={styles.headerTitle}>{playback.movie.title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Minimize player" onPress={onMini} style={styles.controlIcon}><Ionicons name="chevron-down" size={22} color={C.text}/></Pressable></View>}
    {error?<View style={styles.failure}><Ionicons name="alert-circle-outline" color={C.accent} size={28}/><Text style={styles.errorTitle}>{error.includes('discontinued-version notice')?'Source update required':'Source unavailable'}</Text><Text style={styles.errorBody}>{error}</Text><Pressable accessibilityRole="button" onPress={()=>{setReconnect(true);setReload(value=>value+1);}} style={styles.retryButton}><Text style={styles.retryText}>Reconnect & retry</Text></Pressable></View>:stream?<Player key={`${playback.movie.id}:${playback.season}:${playback.episode}:${stream.url}`} stream={stream} playback={playback} resume={resume} record={record} mini={mini} landscape={landscape} onMini={onMini} onClose={onClose} onRetry={()=>setReload(value=>value+1)}/>:<View style={[styles.loading,!landscape&&styles.loadingPortrait]}><ActivityIndicator color={C.accent}/><Text style={styles.loadingText}>Setting the scene…</Text><Text style={styles.body}>Connecting to your movie source.</Text></View>}
    {!mini&&!landscape&&playback.movie.series&&<ScrollView style={styles.episodePanel} contentContainerStyle={styles.episodeContent}>
      <Text style={styles.kicker}>SEASON {playback.season} · EPISODE {playback.episode}</Text>{!!episodeError&&<Text style={styles.body}>{episodeError}</Text>}
      {!!seasons.length&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{seasons.map(item=><Pressable key={item.seasonNumber} accessibilityRole="button" accessibilityState={{selected:Number(item.seasonNumber)===playback.season}} style={[styles.chip,Number(item.seasonNumber)===playback.season&&styles.chipSelected]} onPress={()=>onSelectEpisode({movie:playback.movie,season:Number(item.seasonNumber),episode:Number(item.episodes[0]?.episodeNumber||1)})}><Text style={{color:Number(item.seasonNumber)===playback.season?C.bg:C.text}}>Season {item.seasonNumber}</Text></Pressable>)}</ScrollView>}
      {!!selected?.episodes.length&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>{selected.episodes.map(item=><Pressable key={item.id} accessibilityRole="button" accessibilityState={{selected:Number(item.episodeNumber)===playback.episode}} accessibilityLabel={`Play episode ${item.episodeNumber}: ${item.title}`} style={[styles.chip,Number(item.episodeNumber)===playback.episode&&styles.chipSelected]} onPress={()=>onSelectEpisode({movie:playback.movie,season:playback.season,episode:Number(item.episodeNumber)})}><Text numberOfLines={1} style={{color:Number(item.episodeNumber)===playback.episode?C.bg:C.text}}>{item.episodeNumber}. {item.title}</Text></Pressable>)}</ScrollView>}
    </ScrollView>}
  </SafeAreaView>;
}

const styles=StyleSheet.create({
  screen:{flex:1,backgroundColor:C.bg},miniRoot:{backgroundColor:'#000'},header:{height:56,flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:14},headerTitle:{flex:1,color:C.text,fontSize:15,fontWeight:'700'},controlIcon:{width:38,height:38,borderRadius:19,alignItems:'center',justifyContent:'center',backgroundColor:'#15102099'},
  videoFrame:{flex:1,width:'100%',minHeight:220,backgroundColor:'#000',overflow:'hidden'},fullscreenFrame:{flex:1,width:'100%',height:undefined,aspectRatio:undefined,maxHeight:undefined},miniFrame:{flex:1,width:'100%',height:'100%',aspectRatio:undefined,maxHeight:undefined,minHeight:undefined},nativeLoading:{...StyleSheet.absoluteFill,alignItems:'center',justifyContent:'center'},videoError:{...StyleSheet.absoluteFill,alignItems:'center',justifyContent:'center',padding:22,backgroundColor:'#120F1B'},videoErrorText:{color:C.text,textAlign:'center',marginTop:9},
  controls:{...StyleSheet.absoluteFill,justifyContent:'space-between'},topShade:{position:'absolute',top:0,left:0,right:0,height:'35%'},bottomShade:{position:'absolute',bottom:0,left:0,right:0,height:'48%'},topControls:{flexDirection:'row',alignItems:'center',gap:8,padding:12},videoTitle:{color:'#fff',fontSize:14,fontWeight:'700'},videoSubtitle:{color:'#FFFFFFBB',fontSize:9,letterSpacing:1.1,marginTop:3},centerControls:{flexDirection:'row',alignItems:'center',justifyContent:'center',gap:25},transport:{width:54,height:54,alignItems:'center',justifyContent:'center'},seconds:{color:'#fff',fontSize:9,marginTop:-3},playButton:{width:62,height:62,borderRadius:31,backgroundColor:'#0007',alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:'#FFFFFF77'},bottomControls:{paddingHorizontal:12,paddingBottom:12},timeline:{flexDirection:'row',alignItems:'center',gap:8},seekTouch:{height:28,flex:1,justifyContent:'center'},seekTrack:{height:4,borderRadius:2,backgroundColor:'#FFFFFF70',justifyContent:'center'},seekFill:{height:4,borderRadius:2,backgroundColor:C.accent},seekThumb:{position:'absolute',width:11,height:11,borderRadius:6,marginLeft:-5,backgroundColor:'#fff'},timeText:{color:'#fff',fontSize:10,minWidth:78,textAlign:'right'},languageButton:{minHeight:34,paddingHorizontal:8,borderRadius:8,backgroundColor:'#0008',flexDirection:'row',gap:4,alignItems:'center'},languageButtonText:{color:'#fff',fontSize:9},audioToast:{position:'absolute',bottom:70,alignSelf:'center',maxWidth:'90%',paddingHorizontal:14,paddingVertical:10,borderRadius:18,backgroundColor:'#211A2BEE',borderWidth:1,borderColor:C.line},audioToastText:{color:C.text,fontSize:12,textAlign:'center'},settingsLabel:{color:C.muted,fontSize:10,letterSpacing:1.2,marginTop:4},scaleChoices:{flexDirection:'row',gap:10,marginTop:12},scaleChoice:{flex:1,minHeight:44,alignItems:'center',justifyContent:'center',borderRadius:12,borderWidth:1,borderColor:C.line},scaleChoiceSelected:{backgroundColor:C.accent,borderColor:C.accent},scaleChoiceText:{color:C.text,fontWeight:'700'},scaleHelp:{color:C.muted,fontSize:11,marginTop:10},miniControls:{...StyleSheet.absoluteFill,justifyContent:'center',alignItems:'center'},miniPlay:{backgroundColor:'#0008',borderRadius:22,padding:10},miniProgress:{position:'absolute',bottom:0,left:0,right:0,height:2,backgroundColor:'#FFFFFF55'},
  loading:{flex:1,minHeight:220,alignItems:'center',justifyContent:'center',gap:12,backgroundColor:'#000'},loadingPortrait:{flex:1},loadingText:{color:C.text,fontWeight:'700',fontSize:16},body:{color:C.muted,fontSize:12,lineHeight:19},failure:{flex:1,minHeight:240,alignItems:'center',justifyContent:'center',padding:24,gap:12},errorTitle:{color:C.text,fontSize:19,fontWeight:'700'},errorBody:{color:C.muted,textAlign:'center',lineHeight:21},retryButton:{backgroundColor:C.accent,paddingHorizontal:18,paddingVertical:12,borderRadius:22},retryText:{color:C.bg,fontWeight:'800'},episodePanel:{flexGrow:0,maxHeight:230},episodeContent:{padding:16,gap:10},kicker:{color:C.accent,fontSize:10,letterSpacing:1.4,fontWeight:'700'},chips:{gap:8,paddingVertical:4},chip:{paddingHorizontal:15,paddingVertical:12,borderWidth:1,borderColor:C.line,borderRadius:22,maxWidth:245},chipSelected:{backgroundColor:C.accent,borderColor:C.accent},
  modalShade:{flex:1,backgroundColor:'#000A',justifyContent:'flex-end'},picker:{maxHeight:'70%',backgroundColor:C.panel,borderTopLeftRadius:22,borderTopRightRadius:22,padding:20,borderWidth:1,borderColor:C.line},pickerHeader:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:12},pickerTitle:{color:C.text,fontSize:12,fontWeight:'800',letterSpacing:1.4},smallIcon:{padding:8},search:{height:42,paddingHorizontal:13,color:C.text,backgroundColor:C.bg,borderRadius:10,marginBottom:8},unavailable:{color:C.muted,paddingVertical:18,fontSize:13},trackChoice:{minHeight:48,borderBottomWidth:StyleSheet.hairlineWidth,borderBottomColor:C.line,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},trackLabel:{color:C.text,fontSize:14},
});
