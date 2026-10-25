import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Image as CachedImage, type ImageProps } from 'expo-image';
import { StyleSheet, View, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { artworkChoices, rememberArtwork } from './artwork';
import { colors as C } from './theme';

export const ArtworkBackend = createContext('');
export function prefetchArtwork(uri: string, base: string) {
  const url = artworkChoices(uri, base, 'backdrop')[0];
  if (url) void CachedImage.prefetch(url, 'memory-disk').catch(() => {});
}
export function Image(props: ImageProps & { artworkSize?: 'poster' | 'backdrop' }) {
  const base = useContext(ArtworkBackend);
  const uri = props.source && !Array.isArray(props.source) && typeof props.source === 'object' && 'uri' in props.source ? props.source.uri || '' : typeof props.source === 'string' ? props.source : '';
  return <RecoveringImage key={`${base}:${uri}`} {...props} uri={uri} base={base} />;
}
function RecoveringImage({ uri, base, onError, resizeMode, artworkSize = 'poster', ...props }: ImageProps & { uri: string; base: string; artworkSize?: 'poster' | 'backdrop' }) {
  const choices = useMemo(() => artworkChoices(uri, base, artworkSize), [uri, base, artworkSize]);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failed = !!uri && attempt >= choices.length;
  // Some native image requests never report an error when the CDN is unreachable.
  useEffect(() => {
    // Browsers defer offscreen images; a timer must not expire before they become visible.
    if (Platform.OS === 'web' || !uri || loaded || failed) return;
    const timer = setTimeout(() => setAttempt(n => n + 1), 7000);
    return () => clearTimeout(timer);
  }, [uri, attempt, loaded, failed]);
  if (failed || (!uri && !props.source)) return <View pointerEvents="none" accessibilityLabel="Artwork unavailable" style={[props.style, { backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' }]}><LinearGradient colors={[C.panel, C.bg]} style={StyleSheet.absoluteFill}/><Ionicons name="film-outline" size={30} color={C.green}/></View>;
  const fit = props.contentFit || (resizeMode === 'stretch' ? 'fill' : resizeMode === 'center' ? 'none' : resizeMode === 'repeat' ? 'cover' : resizeMode) || 'cover';
  return <CachedImage {...props} contentFit={fit} key={attempt} cachePolicy="memory-disk" transition={180} priority={artworkSize === 'backdrop' ? 'high' : 'normal'} source={uri ? { uri: choices[attempt] } : props.source} onLoad={event => { setLoaded(true); if (uri) rememberArtwork(uri, base, artworkSize, choices[attempt]); props.onLoad?.(event); }} onError={event => { setLoaded(false); if (attempt + 1 < choices.length) setAttempt(n => n + 1); else { setAttempt(choices.length); onError?.(event); } }} />;
}
export function ImageBackground({ children, style, imageStyle, ...props }: ImageProps & { children?: React.ReactNode; imageStyle?: ImageProps['style']; artworkSize?: 'poster' | 'backdrop' }) {
  return <View style={style}><LinearGradient colors={['#49304D', C.panel, C.bg]} style={StyleSheet.absoluteFill}/><Image {...props} style={[StyleSheet.absoluteFill, imageStyle]} />{children}</View>;
}
