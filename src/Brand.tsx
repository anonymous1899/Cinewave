import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Image, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors as C } from './theme';

export function BrandMark({ size = 48 }: { size?: number }) {
  return <Image accessibilityLabel="Cinewave logo" source={require('../assets/brand-mark.png')} style={{ width: size, height: size }} />;
}
export function BrandLoading({ compact = false, label = 'Your next story is on its way' }: { compact?: boolean; label?: string }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1, duration: 1600, useNativeDriver: true }), Animated.timing(pulse, { toValue: 0, duration: 1600, useNativeDriver: true })]));
    animation.start(); return () => animation.stop();
  }, [pulse]);
  return <LinearGradient colors={['#392346', '#20132F', C.bg]} style={[s.screen, compact && { minHeight: 180, padding: 12 }]}>
    {!compact && <><View style={s.halo}/><View style={s.haloSmall}/><Text style={s.eyebrow}>STORIES AFTER DARK</Text></>}
    <Animated.View style={[s.orbit, compact && { padding: 4 }, { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }] }]}><BrandMark size={compact ? 52 : 142} /></Animated.View>
    <Text style={[s.name, compact && { fontSize: 20, marginTop: 6 }]}>cinewave<Text style={{ color: C.accent }}>.</Text></Text>
    <Text style={[s.tag, compact && { marginTop: 6, fontSize: 11 }]}>{label}</Text><ActivityIndicator color={C.accent} style={{ marginTop: compact ? 10 : 22 }} />
    {!compact && <Text style={s.footer}>DIM THE LIGHTS. FIND YOUR NEXT STORY.</Text>}
  </LinearGradient>;
}
const s = StyleSheet.create({ screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, overflow: 'hidden' }, halo: { position: 'absolute', width: 420, height: 420, borderRadius: 210, borderWidth: 1, borderColor: '#FF936F18', transform: [{ translateY: -25 }] }, haloSmall: { position: 'absolute', width: 310, height: 310, borderRadius: 155, borderWidth: 1, borderColor: '#B8A1FF18', backgroundColor: '#B8A1FF05', transform: [{ translateY: -25 }] }, eyebrow: { color: C.accent, letterSpacing: 4, fontSize: 9, marginBottom: 45 }, footer: { position: 'absolute', bottom: 38, color: C.muted, letterSpacing: 1.7, fontSize: 8 }, orbit: { borderWidth: 1, borderColor: '#B8A1FF25', borderRadius: 120, padding: 8, backgroundColor: '#B8A1FF08' }, name: { color: C.text, fontSize: 36, fontWeight: '800', letterSpacing: -1.5, marginTop: 16 }, tag: { color: C.muted, fontSize: 12, marginTop: 10, textAlign: 'center' } });
