import type { ExpoConfig } from 'expo/config';
const development = process.env.APP_VARIANT !== 'production' && process.env.EAS_BUILD_PROFILE !== 'production';
const config: ExpoConfig = {
  name: 'Cinewave', slug: 'cinewave', version: '1.0.0', scheme: 'cinewave',
  userInterfaceStyle: 'dark', orientation: 'default', backgroundColor: '#151020', icon: './assets/icon.png',
  ios: { requireFullScreen: true, supportsTablet: true, bundleIdentifier: 'com.cinewave.mobile', infoPlist: {
    NSLocalNetworkUsageDescription: 'Connect to your locally hosted movie library.',
    NSAppTransportSecurity: { NSAllowsLocalNetworking: true, ...(development ? { NSAllowsArbitraryLoads: true } : {}) }
  } },
  android: { package: 'com.cinewave.mobile', adaptiveIcon: { foregroundImage: './assets/brand-mark.png', backgroundColor: '#151020' } },
  plugins: ['expo-image', 'expo-system-ui', 'expo-screen-orientation', ['expo-splash-screen', { image: './assets/brand-mark.png', imageWidth: 180, backgroundColor: '#151020' }], ['expo-navigation-bar', { enforceContrast: false, style: 'light' }], 'expo-status-bar', './plugins/withWindowsNativePaths.cjs', './plugins/withWebViewFullscreen.cjs', './plugins/withRemoveOverlayPermission.cjs', ['./plugins/withLocalBackend.cjs', { enabled: development }], ['expo-video', { supportsPictureInPicture: true, supportsBackgroundPlayback: true }]],
};
export default config;
