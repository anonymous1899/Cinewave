import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { colors as C } from './theme';
import { checkEmbeddedAudio, type AudioCheck } from './providers/audio';
import { languageName } from './audioLanguage';
import type { EmbedSelection } from './providers/embedded';

export default function EmbeddedAudioMenu({ visible, selection, onClose }: { visible: boolean; selection: EmbedSelection; onClose: () => void }) {
  const [requested, setRequested] = useState('');
  const [result, setResult] = useState<AudioCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    let alive = true;
    if (visible) AsyncStorage.getItem('cinewave:audio-language').then(value => { if (alive) setRequested(value || ''); }).catch(() => {});
    return () => { alive = false; request.current?.abort(); request.current = null; };
  }, [visible, selection.tmdbId, selection.kind, selection.season, selection.episode]);
  async function check() {
    if (request.current && !request.current.signal.aborted) return;
    const controller = new AbortController(); request.current = controller;
    setBusy(true); setError(''); setResult(null);
    try {
      const data = await checkEmbeddedAudio(selection, requested, controller.signal);
      if (!controller.signal.aborted) {
        setResult(data);
        if (data.language) void AsyncStorage.setItem('cinewave:audio-language', data.language).catch(() => {});
      }
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Audio language check failed.'); }
    finally { if (!controller.signal.aborted) setBusy(false); if (request.current === controller) request.current = null; }
  }
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}><View style={s.shade}><View style={s.sheet}>
    <View style={s.header}><Text style={s.title}>Audio language</Text><Pressable accessibilityRole="button" accessibilityLabel="Close audio languages" onPress={onClose} style={s.close}><Ionicons name="close" size={22} color={C.text}/></Pressable></View>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
      <Text style={s.current}>Provider default audio</Text><Text style={s.body}>Cinewave has not forced a language. The selected track is managed inside the video player.</Text>
      <Text style={s.body}>Check another language by name or code. Only verified playable tracks can trigger a source change.</Text>
      <TextInput accessibilityLabel="Requested audio language" placeholder="Hindi, hi, Malayalam, ml…" placeholderTextColor={C.muted} autoCapitalize="none" autoCorrect={false} value={requested} onChangeText={setRequested} style={s.input}/>
      <Pressable accessibilityRole="button" disabled={busy || !selection.tmdbId} onPress={() => void check()} style={({ pressed }) => [s.check, { opacity: busy || pressed ? .65 : 1 }]}>{busy ? <ActivityIndicator color={C.bg}/> : <Text style={s.checkText}>Check current sources</Text>}</Pressable>
      {!!error && <Text accessibilityRole="alert" style={s.body}>{error}</Text>}
      {result && <><Text accessibilityRole="alert" style={s.body}>{result.language ? `${languageName(result.language)}: ` : ''}{result.message}</Text>{result.providers.map(provider => <View key={provider.providerId} style={s.source}><Text style={s.current}>{provider.name} · {provider.detection === 'error' ? 'Check failed' : 'Availability unknown'}</Text><Text style={s.body}>{provider.message}</Text></View>)}</>}
      <Text style={s.body}>Use the embedded player’s audio menu for any tracks it offers. Your video, position, subtitles and fullscreen state are kept while this menu checks capabilities.</Text>
    </ScrollView>
  </View></View></Modal>;
}
const s = StyleSheet.create({ shade:{flex:1,backgroundColor:'#0008',justifyContent:'flex-end'},sheet:{backgroundColor:C.bg,borderTopLeftRadius:24,borderTopRightRadius:24,padding:22,paddingBottom:32,maxHeight:'80%',borderWidth:1,borderColor:C.line},header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',marginBottom:14},title:{color:C.text,fontWeight:'800',fontSize:20},close:{width:44,height:44,alignItems:'center',justifyContent:'center'},current:{color:C.green,fontWeight:'700',fontSize:13},body:{color:C.muted,fontSize:13,lineHeight:20},input:{minHeight:48,color:C.text,backgroundColor:C.panel,borderColor:C.line,borderWidth:1,borderRadius:14,paddingHorizontal:14},check:{minHeight:46,borderRadius:16,backgroundColor:C.accent,alignItems:'center',justifyContent:'center'},checkText:{color:C.bg,fontWeight:'800'},source:{backgroundColor:C.panel,padding:14,borderRadius:14,gap:8} });
