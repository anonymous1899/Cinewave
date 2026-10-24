import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors as C } from './theme';

export function BrandMark({ size = 48 }: { size?: number }) {
  return <Image accessibilityLabel="Cinewave logo" source={require('../assets/brand-mark.png')} style={{ width: size, height: size }} />;
}
export function BrandLoading({ compact = false, label = 'Your next story is on its way' }: { compact?: boolean; label?: string }) {
  const [entrance, setEntrance] = useState({ opacity: 0, scale: .94 });
  useEffect(() => {
    let frame = 0;
    let startedAt = 0;
    const animate = (time: number) => {
      if (!startedAt) startedAt = time;
      const progress = Math.min(1, (time - startedAt) / 460);
      const eased = 1 - (1 - progress) ** 3;
      setEntrance({ opacity: eased, scale: .94 + eased * .06 });
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <LinearGradient colors={['#17121F', '#100D16', '#09080D']} style={[s.screen, compact && { minHeight: 180, padding: 12 }]}>
    <View style={[s.orbit, compact && { padding: 4 }, { opacity: entrance.opacity, transform: [{ scale: entrance.scale }] }]}><BrandMark size={compact ? 52 : 132} /></View>
    {!compact && <Text style={s.name}>Cinewave</Text>}
    {compact && <Text style={[s.tag, { marginTop: 12 }]}>{label}</Text>}
    <ActivityIndicator color={C.accent} style={{ marginTop: compact ? 10 : 22, opacity: entrance.opacity }} />
  </LinearGradient>;
}
const s = StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden', backgroundColor: '#09080D' }, orbit: { borderWidth: 1, borderColor: '#B8A1FF25', borderRadius: 40, padding: 8, backgroundColor: '#B8A1FF08' }, name: { color: C.text, fontSize: 24, fontWeight: '700', letterSpacing: -.3, marginTop: 18 }, tag: { color: C.muted, fontSize: 12, marginTop: 10, textAlign: 'center' } });
