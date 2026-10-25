import test from 'node:test';
import assert from 'node:assert/strict';
import { Api } from '../src/api.ts';
import { categoryForShelf } from '../src/categories.ts';

test('international shelf pagination keeps its source category', () => {
  assert.equal(categoryForShelf('Bollywood','home'),'bollywood');
  assert.equal(categoryForShelf('Korean Dramas','home'),'korean');
  assert.equal(categoryForShelf('Anime','home'),'anime-jp');
  assert.equal(categoryForShelf('Animation','home'),'anime');
});

test('home caches collections across tabs, refreshes explicitly, and isolates pages', async () => {
  const old = globalThis.fetch; const calls=[];
  globalThis.fetch=async url=> { calls.push(url);return new Response(JSON.stringify(url.endsWith('/user-info')?{}:{data:{list:[{title:'Bollywood',items:[{id:'42',title:'Dangal'}]}]}})); };
  try {
    const api=new Api('http://localhost:8000');
    const first=await api.home('bollywood');
    assert.equal(await api.home('bollywood'),first);
    assert.equal(calls.length,2);
    await api.home('bollywood',undefined,2);
    await api.home('bollywood',undefined,1,true);
    assert.equal(calls.length,4);
    assert.ok(calls.some(url=>url.endsWith('/discover/bollywood?page=2')));
    assert.equal(api.cachedHome('movies'),undefined);
  } finally {globalThis.fetch=old;}
});

test('search preserves original-script titles in the request', async () => {
 const old=globalThis.fetch;const calls=[];
 globalThis.fetch=async url=>{calls.push(url);return new Response(JSON.stringify({data:{items:[]}}));};
 try {await new Api('http://localhost:8000').search('기생충');assert.equal(new URL(calls.at(-1)).searchParams.get('q'),'기생충');} finally {globalThis.fetch=old;}
});
test('bootstraps one guest session before concurrent requests and includes cookies', async () => {
  const previous = globalThis.fetch; const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url, options }); return new Response(JSON.stringify(url.endsWith('/user-info') ? { logged_in: false } : { code: 0, data: { items: [{ subjectId: '123', title: 'Result' }] } }), { headers: { 'Content-Type': 'application/json' } }); };
  try { const api = new Api('http://localhost:8000'); const [a] = await Promise.all([api.search('a & b'), api.search('c')]); assert.equal(a[0].id, '123'); assert.equal(calls.filter(x => x.url.endsWith('/user-info')).length, 1); assert.ok(calls.some(x => x.url.endsWith('/search?q=a%20%26%20b'))); assert.ok(calls.every(x => x.options.credentials === 'include')); } finally { globalThis.fetch = previous; }
});
test('surfaces errors returned inside successful HTTP responses', async () => {
  const previous = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify({ code: 500, message: 'Upstream unavailable' }));
  try { await assert.rejects(new Api('http://localhost:8000').request('/home'), /Upstream unavailable/); } finally { globalThis.fetch = previous; }
});

test('automatic startup checks backend health without logging out the existing session', async () => {
  const previous = globalThis.fetch; const paths = [];
  globalThis.fetch = async (url, options) => { const path = new URL(url).pathname; paths.push(path); assert.equal(options.credentials, 'include'); return new Response(JSON.stringify(path === '/health' ? { status: 'ok', configured: true } : { provider: 'watchmode', logged_in: true })); };
  try { const api = new Api('https://api.example.test'); await api.checkConnection(); assert.deepEqual(paths, ['/health', '/user-info']); assert.equal(api.provider, 'watchmode'); }
  finally { globalThis.fetch = previous; }
});
test('rejects missing or non-http playback URLs', async () => {
  const previous = globalThis.fetch; globalThis.fetch = async url => new Response(JSON.stringify(url.endsWith('/user-info') ? {} : { url: 'javascript:bad' }));
  try { await assert.rejects(new Api('http://localhost:8000').stream('ia:classic', 1, 1, '720p'), /playable stream/); } finally { globalThis.fetch = previous; }
});
test('does not pass a successful HTTP notice-video response to the player', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async url => new Response(JSON.stringify(url.endsWith('/user-info') ? {} : { url: 'https://cdn.example.com/other/2026/10/10/80da52722ee7de7a4303290af6783424.mp4', duration: 3600 }));
  try { await assert.rejects(new Api('http://localhost:8000').stream('ia:classic', 1, 1, '720p'), /discontinued-version notice/); } finally { globalThis.fetch = previous; }
});

test('Archive identifiers route to Archive detail and playback without catalogue requests', async () => {
 const previous=globalThis.fetch; const calls=[];
 globalThis.fetch=async url=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('/user-info')?{provider:'moviebox'}:url.includes('/stream/')?{url:'https://archive.org/download/classic/movie.mp4'}:{code:0,data:{id:'ia:classic',title:'Classic',provider:'archive'}}));};
 try {const api=new Api('http://localhost:8000');const movie=await api.detail('ia:classic');assert.equal(movie.provider,'archive');await api.stream(movie.id,1,1,'720p');assert.ok(calls.some(x=>x.includes('/archive/detail/classic')));assert.ok(calls.some(x=>x.includes('/archive/stream/classic?')));} finally {globalThis.fetch=previous;}
});

test('movie and TV playback never calls the retired native stream endpoint', async () => {
  const previous = globalThis.fetch; const calls = [];
  globalThis.fetch = async url => { calls.push(url); throw new Error('Unexpected network request'); };
  try {
    const api = new Api('http://localhost:8000');
    await assert.rejects(api.stream('3173903', 2, 5, '720p'), /VidSrc/);
    const initial = { id: '3173903', title: 'Breaking Bad', provider: 'watchmode', tmdbId: 1396, tmdbType: 'tv', series: true };
    assert.equal((await api.playbackMetadata(initial)).tmdbId, 1396);
    await assert.rejects(api.playbackMetadata({ ...initial, tmdbType: 'movie' }), /inconsistent/);
    assert.deepEqual(calls, []);
  } finally { globalThis.fetch = previous; }
});

test('Watchmode supplies verified playback identity when an older saved title has none', async () => {
  const previous = globalThis.fetch; const paths = [];
  globalThis.fetch = async url => { paths.push(new URL(url).pathname); return new Response(JSON.stringify(url.endsWith('/user-info') ? { provider: 'watchmode' } : { code: 0, data: { id: '3173903', title: 'Breaking Bad', subjectType: 2, provider: 'watchmode', tmdbId: 1396, tmdbType: 'tv' } })); };
  try {
    const api = new Api('http://localhost:8000');
    assert.equal((await api.playbackMetadata({ id: '3173903', title: 'Breaking Bad', provider: 'watchmode', series: true })).tmdbId, 1396);
    assert.deepEqual(paths, ['/user-info', '/detail/3173903']);
    await assert.rejects(api.playbackMetadata({ id: 'old', title: 'Saved', provider: 'moviebox', series: false }), /previous catalogue/);
  } finally { globalThis.fetch = previous; }
});
