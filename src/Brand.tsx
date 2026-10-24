import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Image, StyleSheet, Text } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors as C } from './theme';

export function BrandMark({ size = 48 }: { size?: number }) {
  return <Image accessibilityLabel="Cinewave logo" source={require('../assets/brand-mark.png')} style={{ width: size, height: size }} />;
}
export function BrandLoading({ compact = false, label = 'Your next story is on its way' }: { compact?: boolean; label?: string }) {
  const [entrance] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.timing(entrance, { toValue: 1, duration: 520, useNativeDriver: true });
    animation.start(); return () => animation.stop();
  }, [entrance]);
  const opacity = entrance;
  const scale = entrance.interpolate({ inputRange: [0, 1], outputRange: [.94, 1] });
  return <LinearGradient colors={['#17121F', '#100D16', '#09080D']} style={[s.screen, compact && { minHeight: 180, padding: 12 }]}>
    <Animated.View style={[s.orbit, compact && { padding: 4 }, { opacity, transform: [{ scale }] }]}><BrandMark size={compact ? 52 : 132} /></Animated.View>
    {!compact && <Text style={s.name}>Cinewave</Text>}
    {compact && <Text style={[s.tag, { marginTop: 12 }]}>{label}</Text>}
    <ActivityIndicator color={C.accent} style={{ marginTop: compact ? 10 : 22, opacity }} />
  </LinearGradient>;
}
const s = StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden', backgroundColor: '#09080D' }, orbit: { borderWidth: 1, borderColor: '#B8A1FF25', borderRadius: 120, padding: 8, backgroundColor: '#B8A1FF08' }, name: { color: C.text, fontSize: 24, fontWeight: '700', letterSpacing: -.3, marginTop: 18 }, tag: { color: C.muted, fontSize: 12, marginTop: 10, textAlign: 'center' } });
