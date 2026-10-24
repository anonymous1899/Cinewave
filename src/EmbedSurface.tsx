import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { allowEmbedRequest, embedDocument, type EmbeddedProvider } from './providers/embedded';
import { fullscreenBridge, fullscreenMessage } from './playerFullscreen';
export type EmbedSurfaceHandle = { exitFullscreen: () => void };
export type EmbedSurfaceProps = { url: string; provider: EmbeddedProvider; onLoaded: () => void; onFailure: (message: string) => void; onMessage: (message: string) => void; onFullscreenChange?: (active: boolean) => void; viewport?: { width: number; height: number } };
const EmbedSurface = forwardRef<EmbedSurfaceHandle, EmbedSurfaceProps>(function EmbedSurface({ url, provider, onLoaded, onFailure, onMessage, onFullscreenChange, viewport }, ref) {
  const view = useRef<WebView>(null);
  const token = useRef(`fullscreen-${Date.now()}-${Math.random()}`);
  const source = useMemo(() => ({ html: embedDocument(url, provider)
    .replace('<style>', '<style>iframe#screen{display:block;position:absolute;top:0;left:0;max-width:none;max-height:none}iframe#screen:fullscreen{width:var(--cinewave-player-width,100vw)!important;height:var(--cinewave-player-height,100vh)!important}')
    .replace('</body>', `<script>${fullscreenBridge(token.current)}</script></body>`) }), [url, provider]);
  const resize = () => {
    if (viewport?.width && viewport.height) view.current?.injectJavaScript(`window.__cinewavePlayerResize&&window.__cinewavePlayerResize(${viewport.width},${viewport.height});true;`);
  };
  useEffect(() => {
    if (viewport?.width && viewport.height) view.current?.injectJavaScript(`window.__cinewavePlayerResize&&window.__cinewavePlayerResize(${viewport.width},${viewport.height});true;`);
  }, [viewport?.width, viewport?.height]);
  useImperativeHandle(ref, () => ({ exitFullscreen: () => view.current?.injectJavaScript('window.__cinewaveExitFullscreen&&window.__cinewaveExitFullscreen();true;') }), []);
  return <WebView ref={view} source={source} containerStyle={{ flex: 1, width: '100%', height: '100%', minHeight: 0 }} style={{ flex: 1, width: '100%', height: '100%', backgroundColor: '#000' }}
    automaticallyAdjustContentInsets={false} contentInsetAdjustmentBehavior="never" scrollEnabled={false}
    scalesPageToFit={false}
    javaScriptEnabled domStorageEnabled allowsFullscreenVideo allowsInlineMediaPlayback
    mediaPlaybackRequiresUserAction={false} mixedContentMode="never" allowFileAccess={false}
    javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows
    onOpenWindow={() => { /* Keep external popup windows outside the player. */ }}
    // Route every navigation through our filter; WebView otherwise opens non-whitelisted schemes in the OS.
    originWhitelist={['*']} onShouldStartLoadWithRequest={request => {
      if (request.url === 'about:blank') return true;
      if (provider.isFailure(request.url)) { onFailure('This title could not load. Try another episode or retry later.'); return false; }
      return allowEmbedRequest(provider, request.url, request.isTopFrame);
    }}
    onMessage={event => {
      if (event.nativeEvent.url !== 'about:blank' && event.nativeEvent.url !== '' && !provider.allowsNavigation(event.nativeEvent.url)) return;
      const fullscreen = fullscreenMessage(event.nativeEvent.data, token.current);
      if (fullscreen !== null) { onFullscreenChange?.(fullscreen); return; }
      try { if (JSON.parse(event.nativeEvent.data).type === 'EMBED_LOADED') { onLoaded(); return; } } catch { return; }
      onMessage(event.nativeEvent.data);
    }}
    onLoad={() => { resize(); onLoaded(); }} onError={event => onFailure(event.nativeEvent.description || 'Could not load the embedded player.')}
    onHttpError={event => { if (event.nativeEvent.url === url) onFailure(`Player returned HTTP ${event.nativeEvent.statusCode}.`); }}
    onRenderProcessGone={() => onFailure('Android stopped the player. Tap Retry to reopen it.')}
    onContentProcessDidTerminate={() => onFailure('The player stopped. Tap Retry to reopen it.')}
  />;
});
export default EmbedSurface;
