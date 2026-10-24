import test from 'node:test';
import assert from 'node:assert/strict';
import {vidlink,readPlayerEvent} from '../src/providers/embedded.ts';
const movie={tmdbId:278,kind:'movie',season:1,episode:1};
test('VidLink uses documented movie and TV TMDB routes',()=>{
 assert.equal(new URL(vidlink.url(movie)).pathname,'/movie/278');
 assert.equal(new URL(vidlink.url({...movie,kind:'tv',tmdbId:1396,season:2,episode:3})).pathname,'/tv/1396/2/3');
 assert.equal(new URL(vidlink.url({...movie,startAt:91.8})).searchParams.get('startAt'),'91');
 assert.throws(()=>vidlink.url({...movie,tmdbId:0}),/TMDB/);
 assert.throws(()=>vidlink.url({...movie,kind:'tv',episode:-1}),/episode/);
});
test('embedded navigation stays on provider HTTPS origin and recognizes failure redirects',()=>{
 assert.equal(vidlink.allowsNavigation('https://vidlink.pro/movie/278'),true);
 for(const value of ['https://vidlink.pro.attacker.test/','http://vidlink.pro/','intent://bad','javascript:bad']) assert.equal(vidlink.allowsNavigation(value),false);
 assert.equal(vidlink.isFailure('https://vidlink.pro/?cinewave_error=unavailable'),true);
 assert.equal(vidlink.isFailure('https://example.com/?cinewave_error=unavailable'),false);
});
test('documented player events require matching TMDB identity and valid progress',()=>{
 const raw={type:'PLAYER_EVENT',data:{event:'timeupdate',mtmdbId:278,mediaType:'movie',currentTime:50,duration:100}};
 assert.equal(readPlayerEvent(JSON.stringify(raw),movie).seconds,50);
 assert.equal(readPlayerEvent(JSON.stringify({...raw,data:{...raw.data,mtmdbId:999}}),movie),null);
 assert.equal(readPlayerEvent(JSON.stringify({...raw,data:{...raw.data,currentTime:999}}),movie),null);
 assert.equal(readPlayerEvent('not-json',movie),null);
 assert.equal(readPlayerEvent(JSON.stringify({...raw,data:{...raw.data,mediaType:'tv',season:2,episode:1}}),{...movie,kind:'tv',season:2,episode:3}),null);
});

test('native navigation filter blocks custom schemes without opening external applications',async()=>{
 const {allowEmbedRequest}=await import('../src/providers/embedded.ts');
 assert.equal(allowEmbedRequest(vidlink,'https://vidlink.pro/movie/278',true),true);
 assert.equal(allowEmbedRequest(vidlink,'https://media.example.com/frame',false),true);
 assert.equal(allowEmbedRequest(vidlink,'https://example.com/',true),false);
 for (const url of ['intent://bad','javascript:bad','file:///local','http://example.com/']) {
  assert.equal(allowEmbedRequest(vidlink,url,false),false);
  assert.equal(allowEmbedRequest(vidlink,url,true),false);
 }
});

import {vidsrc, streamingProvider, embedDocument} from '../src/providers/embedded.ts';
test('VidSrc uses current documented TMDB paths and is the default',()=>{
 assert.equal(streamingProvider,vidsrc);
 assert.equal(new URL(vidsrc.url(movie)).pathname,'/embed/movie/278');
 assert.equal(new URL(vidsrc.url({...movie,kind:'tv',season:2,episode:3})).pathname,'/embed/tv/278/2/3');
 assert.equal(new URL(vidsrc.url({...movie,startAt:91.8})).searchParams.get('startAt'),'91');
 assert.throws(()=>vidsrc.url({...movie,tmdbId:0}),/TMDB/);
 assert.throws(()=>embedDocument('https://example.com/',vidsrc),/origin/);
 assert.match(embedDocument(vidsrc.url(movie),vidsrc),/<iframe/);
});
test('VidSrc events save progress only for the selected title',()=>{
 const data={player_info:{tmdb:278,mediaType:'movie'},player_status:'playing',player_progress:25,player_duration:100};
 assert.equal(readPlayerEvent(JSON.stringify({type:'PLAYER_EVENT',data}),movie).seconds,25);
 assert.equal(readPlayerEvent(JSON.stringify({type:'PLAYER_EVENT',data}),{...movie,tmdbId:999}),null);
});

test('native embed accepts provider playback without an iframe sandbox',()=>{
 const html=embedDocument(vidsrc.url(movie),vidsrc);
 assert.doesNotMatch(html, /\bsandbox\s*=/);
 assert.match(html, /allowfullscreen/);
 assert.match(html, /allow=[^>]*fullscreen/);
 assert.match(html, /encrypted-media/);
 assert.throws(()=>embedDocument('https://advert.example/',vidsrc),/origin/);
});
