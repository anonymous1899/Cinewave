import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { PlayerOrientationSession, fullscreenBridge, fullscreenMessage } from '../src/playerFullscreen.ts';

test('fullscreen transitions rotate both ways and restore the original platform policy once', async () => {
  const calls = [];
  const previous = { screenOrientationConstantAndroid: -1 };
  const session = new PlayerOrientationSession({
    capture: async () => previous,
    landscape: async () => { calls.push('landscape'); },
    portrait: async () => { calls.push('portrait'); },
    restore: async value => { assert.equal(value, previous); calls.push('restore'); },
  });
  const enter = session.change(true), exit = session.change(false);
  await Promise.all([enter, exit]);
  await session.dispose();
  await session.dispose();
  await session.change(true);
  assert.deepEqual(calls, ['landscape', 'portrait', 'restore']);
});

test('closing before orientation capture finishes cancels stale entry and still restores', async () => {
  const capture = Promise.withResolvers(); const calls = [];
  const session = new PlayerOrientationSession({ capture: () => capture.promise,
    landscape: async () => { calls.push('landscape'); }, portrait: async () => {},
    restore: async previous => { calls.push(previous); },
  });
  const enter = session.change(true), close = session.dispose();
  capture.resolve('original');
  await Promise.all([enter, close]);
  assert.deepEqual(calls, ['original']);
});

test('a rejected rotation does not prevent later portrait exit or cleanup', async () => {
  const calls = [];
  const session = new PlayerOrientationSession({ capture: async () => 'original',
    landscape: async () => { throw new Error('unsupported'); },
    portrait: async () => { calls.push('portrait'); }, restore: async () => { calls.push('restore'); },
  });
  await assert.rejects(session.change(true), /unsupported/);
  await session.change(false);
  await session.dispose();
  assert.deepEqual(calls, ['portrait', 'restore']);
});

test('wrapper observes nested fullscreen, exits it, and resizes without changing frame source', async () => {
  const messages = [], listeners = {};
  const frame = { style: {}, src: 'https://vsembed.ru/embed/movie/278' };
  const document = { documentElement: { style: { setProperty(name, value) { this[name] = value; } } }, body: { style: {} }, fullscreenElement: null,
    getElementById: id => id === 'screen' ? frame : null,
    addEventListener: (name, callback) => { listeners[name] = callback; },
    exitFullscreen: async () => { document.fullscreenElement = null; listeners.fullscreenchange(); },
  };
  const window = { innerWidth: 400, innerHeight: 225,
    ReactNativeWebView: { postMessage: value => messages.push(JSON.parse(value)) },
    addEventListener: (name, callback) => { listeners[name] = callback; },
  };
  vm.runInNewContext(fullscreenBridge('session'), { document, window });
  document.fullscreenElement = frame; listeners.fullscreenchange(); listeners.webkitfullscreenchange();
  assert.deepEqual(messages.map(x => x.active), [true]);
  window.innerWidth = 900; window.innerHeight = 400; listeners.resize();
  assert.deepEqual(frame.style, { width: '900px', height: '400px' });
  assert.equal(document.documentElement.style['--cinewave-player-width'], '900px');
  assert.equal(document.documentElement.style['--cinewave-player-height'], '400px');
  assert.equal(frame.src, 'https://vsembed.ru/embed/movie/278');
  window.__cinewaveExitFullscreen();
  assert.deepEqual(messages.map(x => x.active), [true, false]);
  assert.equal(fullscreenMessage(JSON.stringify(messages[0]), 'session'), true);
  assert.equal(fullscreenMessage(JSON.stringify(messages[1]), 'session'), false);
  assert.equal(fullscreenMessage(JSON.stringify(messages[0]), 'different'), null);
  assert.equal(fullscreenMessage('{"type":"CINEWAVE_FULLSCREEN","token":"session","active":"true"}', 'session'), null);
  // Android can show its native custom view without any DOM fullscreen event.
  messages.length = 0;
  document.fullscreenElement = null;
  window.__cinewaveNativeFullscreen(true);
  listeners.fullscreenchange();
  assert.deepEqual(messages.map(x => x.active), [true]);
  document.fullscreenElement = frame;
  window.__cinewaveNativeFullscreen(false);
  listeners.fullscreenchange();
  assert.deepEqual(messages.map(x => x.active), [true, false]);
});
