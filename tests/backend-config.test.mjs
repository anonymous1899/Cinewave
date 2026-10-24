import test from 'node:test';
import assert from 'node:assert/strict';
import { backendConfiguration } from '../src/backendConfig.ts';

test('startup uses the configured backend and retains saved endpoints as a fallback', () => {
  assert.deepEqual(backendConfiguration(' https://api.example.test/cinewave/ ', 'https://old.example.test'), { url: 'https://api.example.test/cinewave', error: '' });
  assert.deepEqual(backendConfiguration(undefined, 'https://saved.example.test'), { url: 'https://saved.example.test', error: '' });
});

test('missing or invalid configuration never invents an endpoint or leaks credentials', () => {
  assert.equal(backendConfiguration(undefined).url, '');
  assert.match(backendConfiguration(undefined).error, /not been configured/);
  const invalid = backendConfiguration('https://name:secret@example.test', 'https://saved.example.test');
  assert.equal(invalid.url, '');
  assert.match(invalid.error, /invalid/);
  assert.ok(!invalid.error.includes('secret'));
});
