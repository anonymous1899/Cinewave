import test from 'node:test';
import assert from 'node:assert/strict';
import { Api } from '../src/api.ts';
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
  try { await assert.rejects(new Api('http://localhost:8000').stream('1', 1, 1, '720p'), /playable stream/); } finally { globalThis.fetch = previous; }
});
test('does not pass a successful HTTP notice-video response to the player', async () => {
  const previous = globalThis.fetch;
  globalThis.fetch = async url => new Response(JSON.stringify(url.endsWith('/user-info') ? {} : { url: 'https://cdn.example.com/other/2026/10/10/80da52722ee7de7a4303290af6783424.mp4', duration: 3600 }));
  try { await assert.rejects(new Api('http://localhost:8000').stream('1', 1, 1, '720p'), /discontinued-version notice/); } finally { globalThis.fetch = previous; }
});
test('Watchmode sources remain links and unsafe URLs are filtered', async () => {
  const previous=globalThis.fetch;
  globalThis.fetch=async url=>new Response(JSON.stringify(url.endsWith('/user-info')?{provider:'watchmode'}:{code:0,data:[{id:'1',name:'Provider',url:'https://example.com/watch',type:'sub',region:'US'},{id:'2',name:'Unsafe',url:'javascript:bad'}]}));
  try{const api=new Api('http://localhost:8000');const result=await api.sources('123');assert.equal(api.provider,'watchmode');assert.equal(result.length,1);assert.equal(result[0].type,'sub');}finally{globalThis.fetch=previous;}
});

test('Archive identifiers route to Archive detail and playback without Watchmode requests', async () => {
 const previous=globalThis.fetch; const calls=[];
 globalThis.fetch=async url=>{calls.push(url);return new Response(JSON.stringify(url.endsWith('/user-info')?{provider:'watchmode'}:url.includes('/stream/')?{url:'https://archive.org/download/classic/movie.mp4'}:{code:0,data:{id:'ia:classic',title:'Classic',provider:'archive'}}));};
 try {const api=new Api('http://localhost:8000');const movie=await api.detail('ia:classic');assert.equal(movie.provider,'archive');await api.stream(movie.id,1,1,'720p');assert.ok(calls.some(x=>x.includes('/archive/detail/classic')));assert.ok(calls.some(x=>x.includes('/archive/stream/classic?')));} finally {globalThis.fetch=previous;}
});
