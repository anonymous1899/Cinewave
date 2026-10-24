import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkCandidates } from '../src/artwork.ts';
import { spotlight } from '../src/spotlight.ts';
test('artwork recovers with a smaller image and a restricted backend fallback', () => {
 const candidates=artworkCandidates('https://image.tmdb.org/t/p/w780/a.jpg','http://localhost:8000');
 assert.equal(candidates.length,3);
 assert.match(candidates[1], /w342/);
 assert.match(candidates[2], /\/artwork\?url=/);
 assert.deepEqual(artworkCandidates('https://attacker.test/a.jpg','http://localhost:8000'),['https://attacker.test/a.jpg']);
 assert.deepEqual(artworkCandidates('','http://localhost:8000'),[]);
});
test('spotlight mixes shelves, skips missing art and changes with refresh', () => {
 const movie=id=>({id,poster:'https://example.com/'+id});
 const shelves=[{items:[movie('a'),movie('b'),{id:'empty'}]},{items:[movie('a'),movie('c'),movie('d')]}];
 assert.deepEqual(spotlight(shelves,0,3).map(m=>m.id),['a','b','c']);
 assert.deepEqual(spotlight(shelves,3,3).map(m=>m.id),['d','a','b']);
 assert.deepEqual(spotlight([],10),[]);
});

test('spotlight keeps large artwork through backend recovery', () => {
 const candidates = artworkCandidates('https://image.tmdb.org/t/p/w780/banner.jpg', 'http://localhost:8000', 'backdrop');
 assert.match(candidates[0], /w1280/);
 assert.match(decodeURIComponent(candidates.at(-1)), /w1280/);
 assert.ok(candidates.every(url => !url.includes('w342')));
});

test('saved catalogue poster and cast CDN use the bounded image fallback', () => {
 const uri = 'https://pbcdn.aoneroom.com/image/person.jpeg';
 assert.equal(artworkCandidates(uri, 'http://localhost:8000').at(-1), `http://localhost:8000/artwork?url=${encodeURIComponent(uri)}`);
 const untrusted = 'https://pbcdn.aoneroom.com.attacker.test/person.jpeg';
 assert.deepEqual(artworkCandidates(untrusted, 'http://localhost:8000'), [untrusted]);
});
