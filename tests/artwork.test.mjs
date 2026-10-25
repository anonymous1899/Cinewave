import test from 'node:test';
import assert from 'node:assert/strict';
import { artworkCandidates, artworkChoices, rememberArtwork } from '../src/artwork.ts';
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

test('spotlight uses a bounded mobile backdrop through backend recovery', () => {
 const candidates = artworkCandidates('https://image.tmdb.org/t/p/w780/banner.jpg', 'http://localhost:8000', 'backdrop');
 assert.match(candidates[0], /w780/);
 assert.match(candidates[1], /w1280/);
 assert.match(decodeURIComponent(candidates.at(-1)), /w780/);
 assert.ok(candidates.every(url => !url.includes('w342')));
});

test('spotlight prefers complete widescreen titles with real ratings', () => {
 const complete=id=>({id,title:id,backdrop:'https://image.tmdb.org/t/p/original/x.jpg',score:'8.1'});
 const sections=[{items:[{id:'missing-rating',poster:'p'},complete('a'),complete('b'),complete('c')]}];
 assert.deepEqual(spotlight(sections,0).map(m=>m.id),['a','b','c']);
});

test('successful cached recovery is tried first on revisit and isolated by backend and size', () => {
 const uri='https://image.tmdb.org/t/p/original/recover.jpg',base='http://localhost:8000';
 const proxy=artworkCandidates(uri,base,'backdrop').at(-1);
 rememberArtwork(uri,base,'backdrop',proxy);
 assert.equal(artworkChoices(uri,base,'backdrop')[0],proxy);
 assert.match(artworkChoices(uri,base,'poster')[0],/original/);
 assert.match(artworkChoices(uri,'http://other.test','backdrop')[0],/image.tmdb.org/);
 rememberArtwork(uri,base,'backdrop','https://untrusted.test/a.jpg');
 assert.equal(artworkChoices(uri,base,'backdrop')[0],proxy);
});

test('saved catalogue poster and cast CDN use the bounded image fallback', () => {
 const uri = 'https://pbcdn.aoneroom.com/image/person.jpeg';
 assert.equal(artworkCandidates(uri, 'http://localhost:8000').at(-1), `http://localhost:8000/artwork?url=${encodeURIComponent(uri)}`);
 const untrusted = 'https://pbcdn.aoneroom.com.attacker.test/person.jpeg';
 assert.deepEqual(artworkCandidates(untrusted, 'http://localhost:8000'), [untrusted]);
});
