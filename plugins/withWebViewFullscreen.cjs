const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

const marker = '// Cinewave native fullscreen orientation (WebView 13.16.1)';
function patchWebViewSource(source) {
  if (source.includes(marker)) {
    if (!source.includes('window.__cinewaveNativeFullscreen(true)') || !source.includes('window.__cinewaveNativeFullscreen(false)')) throw new Error('Incomplete Cinewave WebView fullscreen patch. Reinstall dependencies before building.');
    return source;
  }
  const replacements = [
    ['val initialRequestedOrientation = activity.requestedOrientation', `${marker}\n            var cinewaveFullscreenOrientation = activity.requestedOrientation`],
    ['activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED', `cinewaveFullscreenOrientation = activity.requestedOrientation
                        activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                        mWebView.evaluateJavascript("window.__cinewaveNativeFullscreen&&window.__cinewaveNativeFullscreen(true);", null)`],
    ['activity.requestedOrientation = initialRequestedOrientation', `activity.requestedOrientation = cinewaveFullscreenOrientation
                        mWebView.evaluateJavascript("window.__cinewaveNativeFullscreen&&window.__cinewaveNativeFullscreen(false);", null)`],
  ];
  for (const [before, after] of replacements) {
    if (source.split(before).length !== 2) throw new Error('WebView native fullscreen source changed. Review the Cinewave plugin before building.');
    source = source.replace(before, after);
  }
  return source;
}

// Expo Go contains its own compiled WebView. This patch applies only when building
// Cinewave's Android binary, and is reapplied after clean dependency installation.
module.exports = function withWebViewFullscreen(config) {
  return withDangerousMod(config, ['android', async mod => {
    const packageFile = require.resolve('react-native-webview/package.json', { paths: [mod.modRequest.projectRoot] });
    const version = JSON.parse(fs.readFileSync(packageFile, 'utf8')).version;
    if (version !== '13.16.1') throw new Error(`Review Cinewave's fullscreen plugin for react-native-webview ${version}; supported version is 13.16.1.`);
    const file = path.join(path.dirname(packageFile), 'android/src/main/java/com/reactnativecommunity/webview/RNCWebViewManagerImpl.kt');
    const source = fs.readFileSync(file, 'utf8');
    const patched = patchWebViewSource(source);
    if (patched !== source) fs.writeFileSync(file, patched);
    return mod;
  }]);
};
module.exports.patchWebViewSource = patchWebViewSource;
