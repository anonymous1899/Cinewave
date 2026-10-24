import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { patchWebViewSource } = require('../plugins/withWebViewFullscreen.cjs');

const original = `val initialRequestedOrientation = activity.requestedOrientation
override fun onShowCustomView() {
 activity.requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
}
override fun onHideCustomView() {
 activity.requestedOrientation = initialRequestedOrientation
}`;

test('native fullscreen callback forces both landscape orientations and reports entry/exit', () => {
  const patched = patchWebViewSource(original);
  assert.ok(patched.includes('ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE'));
  assert.ok(patched.includes('cinewaveFullscreenOrientation = activity.requestedOrientation'));
  assert.ok(patched.includes('activity.requestedOrientation = cinewaveFullscreenOrientation'));
  assert.ok(patched.includes('window.__cinewaveNativeFullscreen(true)'));
  assert.ok(patched.includes('window.__cinewaveNativeFullscreen(false)'));
  assert.equal(patchWebViewSource(patched), patched);
});

test('incompatible native sources stop the build rather than applying a partial patch', () => {
  assert.throws(() => patchWebViewSource(original.replace('initialRequestedOrientation', 'changedName')), /source changed/);
  assert.throws(() => patchWebViewSource('// Cinewave native fullscreen orientation (WebView 13.16.1)'), /Incomplete/);
});
