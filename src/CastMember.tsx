import { Image } from './ArtworkImage';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text } from 'react-native';
import { Api } from './api';
import { colors as C } from './theme';

export default function CastMember({ api, name }: { api: Api; name: string }) {
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [photo, setPhoto] = useState({ avatar: '', source: '' });
  useEffect(() => { const c = new AbortController(); setFailed(false); api.portrait(name, c.signal).then(setPhoto).catch(() => { if (!c.signal.aborted) setFailed(true); }); return () => c.abort(); }, [api, name, retry]);
  return <Pressable accessibilityRole={failed ? "button" : "link"} accessibilityLabel={`${name} photo and credits`} disabled={!photo.source && !failed} onPress={() => failed ? setRetry(n => n + 1) : Linking.openURL(photo.source).catch(() => {})} style={{ width: 86, height: 106, borderRadius: 20, overflow: 'hidden', backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
    {photo.avatar ? <Image source={{ uri: photo.avatar }} style={{ width: '100%', height: '100%' }} /> : <Text style={{ color: C.green, fontSize: 24, fontWeight: '700' }}>{failed ? 'Retry' : name.split(' ').map(n => n[0]).slice(0, 2).join('')}</Text>}
  </Pressable>;
}
