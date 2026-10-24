const { withAndroidManifest } = require('@expo/config-plugins');

/** Remove Expo's broad overlay permission; Cinewave uses Android's native PiP instead. */
module.exports = function withRemoveOverlayPermission(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    const denied = 'android.permission.SYSTEM_ALERT_WINDOW';

    for (const key of ['uses-permission', 'uses-permission-sdk-23', 'uses-permission-sdk-m']) {
      const entries = manifest[key];
      if (!Array.isArray(entries)) continue;
      manifest[key] = entries.filter((entry) => entry.$?.['android:name'] !== denied);
    }

    return modConfig;
  });
};
