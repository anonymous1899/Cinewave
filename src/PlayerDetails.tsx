import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from './ArtworkImage';
import { Api } from './api';
import type { Movie, Season } from './catalog';
import { colors as C } from './theme';
import { nextEpisode } from './playerNavigation';

const WHITE = C.text;
const MUTED = C.muted;
const GREEN = C.green;

export function showPlayerHelp() {
  Alert.alert('Playback help', 'Use fullscreen to rotate the video. Open Audio language for versions supplied by this title. Subtitles and playback settings are available in the video controls. Embedded players manage their own available audio and subtitle tracks.');
}

export function PlayerHeader({ onClose }: { onClose: () => void }) {
  return <View style={s.header}>
    <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onClose} style={s.headerButton}><Ionicons name="chevron-back" color={WHITE} size={29}/></Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Playback help" onPress={showPlayerHelp} style={s.help}><Ionicons name="help-circle-outline" color={WHITE} size={23}/><Text style={s.helpText}>Help</Text></Pressable>
  </View>;
}

function Action({ icon, label, onPress, active = false }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} onPress={onPress} style={({ pressed }) => [s.action, active && { borderColor: C.accent, backgroundColor: '#FF936F20' }, pressed && { opacity: .7, transform: [{ scale: .97 }] }]}><Ionicons name={icon} color={active ? C.accent : WHITE} size={21}/><Text style={[s.actionText, active && { color: C.accent }]}>{label}</Text></Pressable>;
}

function CastPortrait({ api, person }: { api: Api; person: NonNullable<Movie['cast']>[number] }) {
  const [avatar, setAvatar] = useState(person.avatar);
  const [done, setDone] = useState(!!person.avatar);
  useEffect(() => {
    if (person.avatar) return;
    const controller = new AbortController();
    api.portrait(person.name, controller.signal).then(photo => { if (!controller.signal.aborted) setAvatar(photo.avatar); }).catch(() => {}).finally(() => { if (!controller.signal.aborted) setDone(true); });
    return () => controller.abort();
  }, [api, person.name, person.avatar]);
  return <View style={s.castCard}>
    <View accessibilityLabel={`${person.name} portrait`} style={s.castPhoto}>
      {avatar ? <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} resizeMode="cover"/> : done ? <Text style={s.initials}>{person.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</Text> : <ActivityIndicator color={GREEN}/>}
    </View>
    <Text style={s.castName} numberOfLines={1}>{person.name}</Text><Text style={s.castRole} numberOfLines={2}>{person.role}</Text>
  </View>;
}

type Props = {
  api: Api; movie: Movie; seasons: Season[]; season: number; episode: number; episodeError?: string;
  saved: boolean; onToggleSaved: (movie: Movie) => void; onInfo: (movie: Movie) => void; onSelectTitle: (movie: Movie) => void;
  onSelectEpisode: (season: number, episode: number) => void; onAudio: () => void; audioLabel: string; onMini: () => void;
};

export default function PlayerDetails({ api, movie, seasons, season, episode, episodeError, saved, onToggleSaved, onInfo, onSelectTitle, onSelectEpisode, onAudio, audioLabel, onMini }: Props) {
  const [picker, setPicker] = useState<'seasons' | 'episodes' | null>(null);
  const [castData, setCast] = useState<NonNullable<Movie['cast']>>([]);
  const [related, setRelated] = useState<Movie[]>(movie.related || []);
  const [relatedBusy, setRelatedBusy] = useState(!movie.related?.length);
  const [relatedError, setRelatedError] = useState(false);
  const [retry, setRetry] = useState(0);
  const selected = seasons.find(item => Number(item.seasonNumber) === season);
  const next = movie.series ? nextEpisode(seasons, season, episode) : undefined;
  const cast = movie.cast?.length ? movie.cast : castData;
  useEffect(() => {
    if (movie.cast?.length) return;
    const controller = new AbortController();
    api.credits(movie.id, controller.signal).then(value => { if (!controller.signal.aborted) setCast(value); }).catch(() => {});
    return () => controller.abort();
  }, [api, movie.id, movie.cast?.length]);
  useEffect(() => {
    if (movie.related?.length) { setRelated(movie.related); setRelatedBusy(false); return; }
    const controller = new AbortController();
    api.recommendations(movie.id, controller.signal).then(value => { if (!controller.signal.aborted) { setRelated(value.filter(item => item.id !== movie.id)); setRelatedError(false); } }).catch(() => { if (!controller.signal.aborted) setRelatedError(true); }).finally(() => { if (!controller.signal.aborted) setRelatedBusy(false); });
    return () => controller.abort();
  }, [api, movie.id, movie.related, retry]);

  async function share() {
    try { await Share.share({ message: `${movie.title}\n${movie.itemUrl || `cinewave://title/${encodeURIComponent(movie.id)}`}` }); }
    catch { Alert.alert('Sharing unavailable', 'Your device could not open the share menu.'); }
  }
  const metadata = [movie.year !== 'N/A' ? movie.year : '', movie.country, ...(movie.genres || []).slice(0, 2), movie.series && seasons.length ? `${seasons.length} ${seasons.length === 1 ? 'season' : 'seasons'}` : movie.runtime].filter(Boolean);
  return <>
    <ScrollView style={s.details} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <View style={s.titleRow}><Text style={s.title}>{movie.title}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Information about ${movie.title}`} onPress={() => onInfo(movie)} style={s.info}><Text style={s.infoText}>Info</Text><Ionicons name="chevron-forward" color={MUTED} size={19}/></Pressable></View>
      <View style={s.metadata}><Ionicons name={movie.series ? 'tv' : 'film'} size={15} color="#777B80"/>{!!movie.score && movie.score !== 'N/A' && <><Text style={s.separator}>|</Text><Ionicons name="star" size={15} color="#DFBA3B"/><Text style={s.rating}>{movie.score}</Text></>}{metadata.map((item, index) => <React.Fragment key={`${item}-${index}`}><Text style={s.separator}>|</Text><Text style={s.metaText}>{item}</Text></React.Fragment>)}</View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.actions}>
        <Action icon={saved ? 'checkmark' : 'add'} label={saved ? 'In my list' : 'Add to My List'} active={saved} onPress={() => onToggleSaved(movie)}/>
        <Action icon="share-outline" label="Share" onPress={() => void share()}/>
        {next && <Action icon="play-skip-forward" label="Next episode" active onPress={() => onSelectEpisode(next.season, next.episode)}/>}
        <Action icon="reader-outline" label="View more" onPress={() => onInfo(movie)}/>
        <Action icon="copy-outline" label="Mini player" onPress={onMini}/>
      </ScrollView>
      <View style={s.resources}>
        <View style={s.resourceHeading}><Text style={s.heading}>Resources</Text><Text style={s.resourceNote}>Available playback options</Text><Pressable accessibilityRole="button" accessibilityLabel="About audio resources" onPress={showPlayerHelp} style={s.resourceHelp}><Ionicons name="help-circle-outline" size={18} color={MUTED}/></Pressable></View>
        <View style={s.selectors}><Pressable accessibilityRole="button" accessibilityLabel="Change audio language" onPress={onAudio} style={s.selector}><Text numberOfLines={1} style={s.selectorText}>{audioLabel || 'Audio language'}</Text><Ionicons name="chevron-down" size={17} color="#D6D6D6"/></Pressable>{movie.series && <Pressable accessibilityRole="button" disabled={!seasons.length} accessibilityLabel="Change season" onPress={() => setPicker('seasons')} style={[s.selector, !seasons.length && { opacity: .5 }]}><Text style={s.selectorText}>Season {String(season).padStart(2, '0')}</Text><Ionicons name="chevron-down" size={17} color="#D6D6D6"/></Pressable>}</View>
        {movie.series && !!selected?.episodes.length && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.episodeRow}>
          <Pressable accessibilityRole="button" accessibilityLabel="Show all episodes" onPress={() => setPicker('episodes')} style={s.episode}><Text style={s.episodeText}>All</Text></Pressable>
          {selected.episodes.map(item => { const active = Number(item.episodeNumber) === episode; return <Pressable key={item.id || item.episodeNumber} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={`Episode ${item.episodeNumber}: ${item.title}`} onPress={() => onSelectEpisode(season, Number(item.episodeNumber))} style={s.episode}>
            {active && <LinearGradient colors={['#49304D', '#694E80']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}/>}
            <Text style={[s.episodeText, active && s.activeEpisodeText]}>{String(item.episodeNumber).padStart(2, '0')}</Text>
          </Pressable>; })}
        </ScrollView>}
        {!!episodeError && movie.series && <Text style={s.notice}>{episodeError}</Text>}
      </View>
      <View style={s.forYouHeader}><Text style={s.forYou}>For you</Text></View>
      {relatedBusy ? <View style={s.posterGrid}>{[0, 1, 2].map(index => <View key={index} style={s.posterCard}><View style={[s.poster, s.skeleton]}/><View style={s.skeletonText}/></View>)}</View> : related.length ? <View style={s.posterGrid}>{related.slice(0, 18).map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Play ${item.title}`} onPress={() => onSelectTitle(item)} style={s.posterCard}><Image source={{ uri: item.poster }} style={s.poster} resizeMode="cover"/><Text numberOfLines={2} style={s.posterTitle}>{item.title}</Text><Text style={s.posterMeta}>{[item.year, item.score && item.score !== 'N/A' ? `★ ${item.score}` : ''].filter(Boolean).join(' · ')}</Text></Pressable>)}</View> : <View style={s.relatedEmpty}><Text style={s.notice}>{relatedError ? 'Recommendations could not load.' : 'No recommendations are available for this title yet.'}</Text>{relatedError && <Pressable accessibilityRole="button" onPress={() => { setRelatedBusy(true); setRetry(value => value + 1); }}><Text style={s.retry}>Retry</Text></Pressable>}</View>}
      {!!cast.length && <View style={s.cast}><Text style={s.heading}>Cast</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.castRow}>{cast.slice(0, 12).map((person, index) => <CastPortrait key={`${person.name}-${index}`} api={api} person={person}/>)}</ScrollView></View>}
    </ScrollView>
    <Modal visible={picker !== null} transparent animationType="slide" onRequestClose={() => setPicker(null)}><Pressable style={s.modalShade} onPress={() => setPicker(null)}><Pressable style={s.sheet} onPress={event => event.stopPropagation()}><View style={s.sheetHeader}><Text style={s.heading}>{picker === 'seasons' ? 'Choose season' : `Season ${season} · Episodes`}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close selection" onPress={() => setPicker(null)} style={s.resourceHelp}><Ionicons name="close" color={WHITE} size={22}/></Pressable></View><ScrollView style={{ maxHeight: 360 }}>{picker === 'seasons' ? seasons.map(item => <Pressable accessibilityRole="button" key={item.seasonNumber} onPress={() => { if (item.episodes[0]) onSelectEpisode(Number(item.seasonNumber), Number(item.episodes[0].episodeNumber)); setPicker(null); }} style={s.sheetChoice}><Text style={[s.selectorText, Number(item.seasonNumber) === season && { color: GREEN }]}>Season {String(item.seasonNumber).padStart(2, '0')}</Text><Text style={s.notice}>{item.episodes.length} episodes</Text></Pressable>) : selected?.episodes.map(item => <Pressable accessibilityRole="button" key={item.id || item.episodeNumber} onPress={() => { onSelectEpisode(season, Number(item.episodeNumber)); setPicker(null); }} style={s.sheetChoice}><Text style={[s.selectorText, Number(item.episodeNumber) === episode && { color: GREEN }]}>{String(item.episodeNumber).padStart(2, '0')} · {item.title}</Text></Pressable>)}</ScrollView></Pressable></Pressable></Modal>
  </>;
}

const s = StyleSheet.create({
  header: { height: 48, backgroundColor: '#000', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 11 }, headerButton: { width: 44, height: 44, borderRadius: 16, backgroundColor: '#241B3399', alignItems: 'center', justifyContent: 'center' }, help: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, helpText: { color: '#C9C9C9', fontSize: 10, marginTop: 1 },
  details: { flex: 1, backgroundColor: C.bg }, content: { paddingBottom: 36 }, titleRow: { paddingHorizontal: 14, paddingTop: 13, flexDirection: 'row', alignItems: 'center', gap: 9 }, title: { color: WHITE, fontSize: 19, lineHeight: 24, fontWeight: '800', flexShrink: 1 }, info: { flexDirection: 'row', alignItems: 'center', minHeight: 32 }, infoText: { color: MUTED, fontSize: 13 }, metadata: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 4, rowGap: 4, paddingHorizontal: 14, marginTop: 5 }, separator: { color: '#535353', fontSize: 13 }, rating: { color: '#DFBA3B', fontSize: 13 }, metaText: { color: MUTED, fontSize: 12 },
  actions: { gap: 9, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 }, action: { minHeight: 46, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6 }, actionText: { color: WHITE, fontSize: 13, fontWeight: '600' }, resources: { paddingTop: 24, paddingBottom: 27 }, resourceHeading: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, marginBottom: 12 }, heading: { color: WHITE, fontSize: 18, fontWeight: '700' }, resourceNote: { color: MUTED, fontSize: 11, flexShrink: 1 }, resourceHelp: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, selectors: { flexDirection: 'row', gap: 10, paddingHorizontal: 14 }, selector: { borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, borderRadius: 14, minHeight: 46, maxWidth: '58%', paddingHorizontal: 11, gap: 8, flexDirection: 'row', alignItems: 'center' }, selectorText: { color: '#D1D1D1', fontSize: 14, flexShrink: 1 }, episodeRow: { paddingHorizontal: 14, gap: 10, paddingTop: 13 }, episode: { width: 54, height: 54, borderRadius: 14, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, episodeText: { color: '#CFCFCF', fontSize: 14 }, activeEpisodeText: { color: C.accent, fontWeight: '800' }, notice: { color: MUTED, fontSize: 12, lineHeight: 18 },
  forYouHeader: { marginHorizontal: 14, borderBottomWidth: 1, borderBottomColor: '#292929', marginTop: 5, marginBottom: 10 }, forYou: { color: WHITE, fontSize: 19, fontWeight: '800', paddingBottom: 12, borderBottomWidth: 3, borderBottomColor: WHITE, alignSelf: 'flex-start' }, posterGrid: { paddingHorizontal: 14, flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' }, posterCard: { width: '31.5%', marginBottom: 18 }, poster: { width: '100%', aspectRatio: 2 / 3, borderRadius: 6, backgroundColor: '#252525' }, posterTitle: { color: WHITE, fontSize: 11, lineHeight: 15, fontWeight: '600', marginTop: 7 }, posterMeta: { color: MUTED, fontSize: 10, marginTop: 4 }, skeleton: { backgroundColor: '#242424' }, skeletonText: { width: '70%', height: 10, backgroundColor: '#242424', borderRadius: 3, marginTop: 10 }, relatedEmpty: { padding: 20, alignItems: 'center', gap: 12 }, retry: { color: GREEN, fontWeight: '700', padding: 8 },
  cast: { marginTop: 10, paddingHorizontal: 14 }, castRow: { gap: 14, paddingTop: 16 }, castCard: { width: 88 }, castPhoto: { width: 88, height: 110, borderRadius: 10, overflow: 'hidden', backgroundColor: '#252525', justifyContent: 'center', alignItems: 'center' }, initials: { color: GREEN, fontSize: 22, fontWeight: '700' }, castName: { color: WHITE, fontSize: 11, fontWeight: '700', marginTop: 7 }, castRole: { color: MUTED, fontSize: 10, lineHeight: 14, marginTop: 4 }, modalShade: { flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end' }, sheet: { padding: 20, paddingBottom: 32, backgroundColor: '#191919', borderTopLeftRadius: 18, borderTopRightRadius: 18 }, sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }, sheetChoice: { paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#353535', gap: 5 },
});
