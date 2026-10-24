import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

export function useLandscape(enabled = true) {
  const { width, height } = useWindowDimensions();
  const [orientation, setOrientation] = useState<ScreenOrientation.Orientation | null>(null);

  useEffect(() => {
    let mounted = true;
    ScreenOrientation.getOrientationAsync().then(value => { if (mounted) setOrientation(value); }).catch(() => {});
    const subscription = ScreenOrientation.addOrientationChangeListener(event => setOrientation(event.orientationInfo.orientation));
    return () => { mounted = false; subscription.remove(); };
  }, []);

  const orientationIsLandscape = orientation === ScreenOrientation.Orientation.LANDSCAPE_LEFT || orientation === ScreenOrientation.Orientation.LANDSCAPE_RIGHT;
  return enabled && Platform.OS !== 'web' && (width > height || orientationIsLandscape);
}
