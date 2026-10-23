import React, { useEffect, useRef } from 'react';
import type { EmbedSurfaceProps } from './EmbedSurface';
export default function EmbedSurface({ url, provider, onLoaded, onFailure, onMessage }: EmbedSurfaceProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => { if (event.origin === provider.origin && event.source === frame.current?.contentWindow) onMessage(JSON.stringify(event.data)); };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [provider, onMessage]);
  return <iframe ref={frame} title="Movie player" src={url} allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen
    onLoad={onLoaded} onError={() => onFailure('Could not load the embedded player.')} style={{ width: '100%', height: '100%', border: 0, background: '#000' }} />;
}
