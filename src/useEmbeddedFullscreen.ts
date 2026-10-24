import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { PlayerOrientationSession } from './playerFullscreen';

export function useEmbeddedFullscreen({ mini, landscape, onClose, exitWebFullscreen }: {
  mini: boolean; landscape: boolean; onClose: () => void; exitWebFullscreen: () => void;
}) {
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const session = useRef<PlayerOrientationSession<ScreenOrientation.PlatformOrientationInfo> | null>(null);
  const close = useRef(onClose);
  const exitWeb = useRef(exitWebFullscreen);
  useEffect(() => { close.current = onClose; exitWeb.current = exitWebFullscreen; }, [onClose, exitWebFullscreen]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const current = new PlayerOrientationSession({
      capture: ScreenOrientation.getPlatformOrientationLockAsync,
      landscape: () => ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE),
      portrait: () => ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP),
      restore: ScreenOrientation.lockPlatformAsync,
    });
    session.current = current;
    return () => { session.current = null; void current.dispose().catch(() => {}); };
  }, []);
  const change = useCallback((active: boolean) => {
    setNativeFullscreen(active);
    if (Platform.OS !== 'web') void session.current?.change(active).catch(() => {});
  }, []);
  const leave = useCallback(() => { exitWeb.current(); change(false); }, [change]);
  useEffect(() => {
    if (!mini) return;
    let active = true;
    exitWeb.current();
    const exiting = session.current?.change(false) || Promise.resolve();
    void exiting.catch(() => {}).then(() => { if (active) setNativeFullscreen(false); });
    return () => { active = false; };
  }, [mini]);
  useEffect(() => {
    if (Platform.OS === 'web' || mini) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (nativeFullscreen || landscape) leave();
      else close.current();
      return true;
    });
    return () => back.remove();
  }, [nativeFullscreen, landscape, mini, leave]);
  return { fullscreen: !mini && (nativeFullscreen || landscape), change, leave };
}
