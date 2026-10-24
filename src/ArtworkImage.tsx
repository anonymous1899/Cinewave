import React, { createContext, useContext, useEffect, useState } from 'react';
import { Image as NativeImage, type ImageProps, type ImageBackgroundProps, StyleSheet, Platform, View, Pressable, Text } from 'react-native';
import { artworkCandidates } from './artwork';
import { colors as C } from './theme';

export const ArtworkBackend = createContext('');
export function Image(props: ImageProps & { artworkSize?: 'poster' | 'backdrop' }) {
  const base = useContext(ArtworkBackend);
  const uri = props.source && !Array.isArray(props.source) && typeof props.source === 'object' ? props.source.uri || '' : '';
  return <RecoveringImage key={`${base}:${uri}`} {...props} uri={uri} base={base} />;
}
function RecoveringImage({ uri, base, onError, artworkSize = 'poster', ...props }: ImageProps & { uri: string; base: string; artworkSize?: 'poster' | 'backdrop' }) {
  const candidates = artworkCandidates(uri, base, artworkSize);
  const choices = Platform.OS !== 'web' && candidates.length > 1 && candidates[candidates.length - 1].includes('/artwork?') ? [candidates[candidates.length - 1], ...candidates.slice(0, -1)] : candidates;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const failed = !!uri && attempt >= choices.length;
  // Some native image requests never report an error when the CDN is unreachable.
  useEffect(() => {
    if (!uri || loaded || failed) return;
    const timer = setTimeout(() => setAttempt(n => n + 1), 10000);
    return () => clearTimeout(timer);
  }, [uri, attempt, loaded, failed]);
  if (failed || (!uri && !props.source)) return <View style={[props.style, { backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' }]}><Pressable accessibilityRole="button" accessibilityLabel="Retry image" onPress={() => { setLoaded(false); setAttempt(0); }}><Text style={{ color: C.muted, fontSize: 11 }}>Retry image</Text></Pressable></View>;
  return <NativeImage {...props} key={attempt} source={uri ? { uri: choices[attempt] } : props.source} onLoad={event => { setLoaded(true); props.onLoad?.(event); }} onError={event => { setLoaded(false); if (attempt + 1 < choices.length) setAttempt(n => n + 1); else { setAttempt(choices.length); onError?.(event); } }} />;
}
export function ImageBackground({ children, style, imageStyle, ...props }: ImageBackgroundProps & { artworkSize?: 'poster' | 'backdrop' }) {
  return <View style={style}><Image {...props} style={[StyleSheet.absoluteFill, imageStyle]} />{children}</View>;
}
