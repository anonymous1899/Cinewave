import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { EmbedSurfaceHandle, EmbedSurfaceProps } from './EmbedSurface';
const EmbedSurface = forwardRef<EmbedSurfaceHandle, EmbedSurfaceProps>(function EmbedSurface({ url, provider, onLoaded, onFailure, onMessage, onFullscreenChange }, ref) {
  const frame = useRef<HTMLIFrameElement>(null);
  useImperativeHandle(ref, () => ({ exitFullscreen: () => { if (document.fullscreenElement === frame.current) void document.exitFullscreen().catch(() => {}); } }), []);
  useEffect(() => {
    const changed = () => onFullscreenChange?.(document.fullscreenElement === frame.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [onFullscreenChange]);
  useEffect(() => {
    const receive = (event: MessageEvent) => { if (event.origin === provider.origin && event.source === frame.current?.contentWindow) onMessage(JSON.stringify(event.data)); };
    window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [provider, onMessage]);
  return <iframe ref={frame} title="Movie player" src={url} allowFullScreen allow="autoplay; picture-in-picture; encrypted-media; fullscreen"
    onLoad={onLoaded} onError={() => onFailure('Could not load the embedded player.')} style={{ width: '100%', height: '100%', border: 0, background: '#000' }} />;
});
export default EmbedSurface;
