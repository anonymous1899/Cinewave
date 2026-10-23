import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from './ArtworkImage';
import { Api } from './api';
import type { Movie } from './catalog';
import { colors as C } from './theme';

const genres = [['home', 'For your next night in'], ['action', 'Action'], ['comedy', 'Comedy'], ['horror', 'Horror'], ['anime', 'Animation'], ['western', 'Series'], ['archive', 'Classics']];
export default function Discover({ api, open }: { api: Api; open: (movie: Movie) => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('home');
  const [movies, setMovies] = useState<Movie[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.min(6, Math.floor((width - 40) / 125)));
  const cardWidth = (width - 40 - (columns - 1) * 12) / columns;
  const searching = query.trim().length >= 2;
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true); setError(''); setMovies([]);
    const timer = setTimeout(async () => {
      try {
        const items = searching ? await api.search(query.trim(), controller.signal, category === 'archive' ? 'archive' : 'watchmode') : (await api.home(category, controller.signal)).flatMap(s => s.items);
        if (!controller.signal.aborted) setMovies([...new Map(items.map(m => [m.id, m])).values()]);
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : 'Could not load titles.'); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }, searching ? 400 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [api, query, category, searching, retry]);
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18 }}>
    <LinearGradient colors={['#49304D', '#251B36']} style={{ padding: 22, borderRadius: 26, gap: 9 }}><Text style={d.kicker}>FOLLOW YOUR CURIOSITY</Text><Text style={d.title}>Find your next{ '\n' }obsession.</Text><Text style={d.body}>Big adventures. Small discoveries. All kinds of stories.</Text></LinearGradient>
    <View style={d.search}><Ionicons name="search-outline" color={C.accent} size={21}/><TextInput accessibilityLabel="Search movies and series" value={query} onChangeText={setQuery} placeholder="Search movies and series" placeholderTextColor={C.muted} style={{ flex: 1, color: C.text, paddingVertical: 14 }} returnKeyType="search" autoCorrect={false}/>{!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')}><Ionicons name="close-circle" size={22} color={C.muted}/></Pressable>}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{genres.map(([id, label]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: category === id }} onPress={() => setCategory(id)} style={[d.chip, category === id && { backgroundColor: C.accent }]}><Text style={{ color: category === id ? C.bg : C.text }}>{label}</Text></Pressable>)}</ScrollView>
    {!query && <View style={{ gap: 10 }}><Text style={d.body}>Try a world you love</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{['Batman', 'Harry Potter', 'Star Wars'].map(term => <Pressable key={term} accessibilityRole="button" onPress={() => setQuery(term)} style={d.chip}><Text style={{ color: C.green }}>↗ {term}</Text></Pressable>)}</View></View>}
    <Text style={{ color: C.text, fontSize: 20, fontWeight: '700' }}>{searching ? `Results for “${query.trim()}”` : genres.find(g => g[0] === category)?.[1]}</Text>
    {busy ? <ActivityIndicator color={C.accent} style={{ margin: 30 }}/> : error ? <View style={d.empty}><Text style={d.body}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry(n => n + 1)}><Text style={{ color: C.accent }}>Try again</Text></Pressable></View> : !movies.length ? <View style={d.empty}><Text style={d.body}>No matches yet. Try a different title or category.</Text></View> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{movies.map(movie => <Pressable key={movie.id} accessibilityRole="button" accessibilityLabel={`Play ${movie.title}`} onPress={() => open(movie)} style={{ width: cardWidth, marginBottom: 10 }}><Image source={movie.poster ? { uri: movie.poster } : undefined} style={{ width: cardWidth, height: cardWidth * 1.48, borderRadius: 17, backgroundColor: C.panel }}/><Text numberOfLines={2} style={{ color: C.text, fontWeight: '600', fontSize: 12, marginTop: 9 }}>{movie.title}</Text><Text style={d.body}>{movie.year} · {movie.series ? 'Series' : 'Film'}</Text></Pressable>)}</View>}
  </ScrollView>;
}
const d = StyleSheet.create({ kicker: { color: C.accent, fontSize: 9, letterSpacing: 2 }, title: { color: C.text, fontSize: 34, fontWeight: '800', lineHeight: 38 }, body: { color: C.muted, fontSize: 12, lineHeight: 19 }, search: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.panel, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: C.line }, chip: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.panel, borderRadius: 20 }, empty: { gap: 15, paddingVertical: 30 } });
