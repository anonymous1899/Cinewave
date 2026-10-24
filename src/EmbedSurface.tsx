import React, { useMemo } from 'react';
import { WebView } from 'react-native-webview';
import { allowEmbedRequest, embedDocument, type EmbeddedProvider } from './providers/embedded';
export type EmbedSurfaceProps = { url: string; provider: EmbeddedProvider; onLoaded: () => void; onFailure: (message: string) => void; onMessage: (message: string) => void };
export default function EmbedSurface({ url, provider, onLoaded, onFailure, onMessage }: EmbedSurfaceProps) {
  const source = useMemo(() => ({ html: embedDocument(url, provider) }), [url, provider]);
  return <WebView source={source} style={{ flex: 1, backgroundColor: '#000' }}
    javaScriptEnabled domStorageEnabled allowsFullscreenVideo={false} allowsInlineMediaPlayback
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
      try { if (JSON.parse(event.nativeEvent.data).type === 'EMBED_LOADED') { onLoaded(); return; } } catch { return; }
      onMessage(event.nativeEvent.data);
    }}
    onLoad={onLoaded} onError={event => onFailure(event.nativeEvent.description || 'Could not load the embedded player.')}
    onHttpError={event => { if (event.nativeEvent.url === url) onFailure(`Player returned HTTP ${event.nativeEvent.statusCode}.`); }}
    onRenderProcessGone={() => onFailure('Android stopped the player. Tap Retry to reopen it.')}
    onContentProcessDidTerminate={() => onFailure('The player stopped. Tap Retry to reopen it.')}
  />;
}
