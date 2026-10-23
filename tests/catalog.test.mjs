import test from 'node:test';
import assert from 'node:assert/strict';
import { items, shelves, movie, backendUrl, validateStream } from '../src/catalog.ts';
test('normalizes region envelopes without rounding long subject IDs', () => {
  const id = '3552262265162844888';
  const data = { list: [{ title: 'Trending', items: [{ subject: { subjectId: id, title: 'A title', cover: { url: '//example.com/a.jpg' }, subjectType: 2 } }, { subjectId: id, title: 'Duplicate' }, { id: '9', actionType: 'category' }] }] };
  const result = shelves(data);
  assert.equal(result[0].title, 'Trending'); assert.equal(result[0].items.length, 1);
  assert.equal(result[0].items[0].id, id); assert.equal(result[0].items[0].poster, 'https://example.com/a.jpg'); assert.equal(result[0].items[0].series, true);
});
test('handles empty responses, flat rankings and search envelopes', () => {
  assert.deepEqual(shelves(null), []); assert.deepEqual(items({ data: { items: [] } }), []);
  assert.equal(shelves([{ id: '1', title: 'Film' }])[0].items[0].title, 'Film');
  assert.equal(items({ data: { items: [{ subjectId: '2', title: 'Search' }] } })[0].id, '2');
  assert.equal(movie({ id: 'collection', isCollection: true }), null);
  assert.equal(movie({ id: 'actor', title: 'Unknown' }), null);
});
test('validates server addresses and preserves subpaths', () => {
  assert.equal(backendUrl(' https://example.com/api/ '), 'https://example.com/api');
  assert.throws(() => backendUrl('file:///a')); assert.throws(() => backendUrl('https://user:password@example.com'));
  assert.throws(() => backendUrl('https://example.com/?token=x'));
});
test('rejects the confirmed upgrade clip even when backend reports a movie-length duration', () => {
  assert.throws(() => validateStream({ url: 'https://cdn.example.com/other/2026/10/10/80da52722ee7de7a4303290af6783424.mp4?token=changed', duration: 3600 }), /discontinued-version notice/);
  const short = { url: 'https://cdn.example.com/other/2026/10/10/legitimate-short.mp4', duration: 23 };
  assert.equal(validateStream(short), short);
});
test('Watchmode titles retain their provider and backdrop', () => {
  const m=movie({id:'123',title:'A Film',provider:'watchmode',backdrop:'https://example.com/b.jpg'});
  assert.equal(m.provider,'watchmode'); assert.equal(m.backdrop,'https://example.com/b.jpg');
});
