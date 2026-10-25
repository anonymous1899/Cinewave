import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Brightness from 'expo-brightness';

// Activity brightness only: never change global Android settings or request that permission.
export function usePlayerBrightness() {
  const [value, setValue] = useState<number | null>(null);
  const current = useRef<number | null>(null);
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    let alive = true;
    let original: number | null = null;
    let usingSystem = true;
    let changed = false;
    queue.current = queue.current.then(async () => {
      if (Platform.OS === 'web' || !await Brightness.isAvailableAsync()) return;
      original = await Brightness.getBrightnessAsync();
      if (Platform.OS === 'android') usingSystem = await Brightness.isUsingSystemBrightnessAsync();
      if (alive) { current.current = original; setValue(original); }
    }).catch(() => {});
    const change = (next: number) => {
      queue.current = queue.current.then(async () => {
        if (!alive || original === null) return;
        await Brightness.setBrightnessAsync(next);
        changed = true;
      }).catch(() => { if (alive) { current.current = null; setValue(null); } });
    };
    apply.current = change;
    return () => {
      alive = false;
      apply.current = () => {};
      queue.current = queue.current.then(async () => {
        if (!changed || original === null) return;
        if (Platform.OS === 'android' && usingSystem) await Brightness.restoreSystemBrightnessAsync();
        else await Brightness.setBrightnessAsync(original);
      }).catch(() => {});
    };
  }, []);
  const apply = useRef<(next: number) => void>(() => {});
  const change = useCallback((next: number) => {
    if (current.current === null) return;
    const clamped = Math.max(.05, Math.min(1, next));
    current.current = clamped; setValue(clamped); apply.current(clamped);
  }, []);
  return { value, change, current };
}
