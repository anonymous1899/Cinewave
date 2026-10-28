# Cinewave

Expo SDK 57 mobile app. **Watchmode supplies catalogue metadata; VidSrc plays movies and TV.** Internet Archive keeps its existing native player. No new streaming provider is introduced.

## Setup

1. Run `npm ci`.
2. Configure the existing `WATCHMODE_API_KEY` in `backend/.env` using `backend/.env.example`. It stays on the server and must never be committed or put in an `EXPO_PUBLIC_` variable. No separate TMDB credential is needed: Watchmode returns verified TMDB IDs.
3. Run `npm run backend` to start `backend.watchmode_server:app` on port 8000.
4. Set `EXPO_PUBLIC_API_URL` to the actual reachable backend address, then run `npm start`. A phone must reach the backend separately from Metro.

## Playback

Movie and TV taps open the existing VidSrc WebView using verified TMDB IDs. The app no longer sends these titles to MovieBox or a native `/stream` endpoint. Invalid or missing IDs produce a recoverable error; catalogue IDs are never guessed to be TMDB IDs. Existing verified IDs start the embed without waiting for episode listings. Automatic fallback to another provider is disabled.

The existing shared player layout, lists, sharing, season/episode selection, recommendations and cast sections remain. VidSrc owns its embedded transport, language and subtitle controls; the app cannot claim to switch audio tracks through an undocumented interface. Autoplay is requested, but the provider may require its own Play tap. No protected streams are extracted and no access restrictions are bypassed.

## Fixes and verification

The unintended playback switch occurred in commit `b80f912`, which replaced all movie/TV entry points with the native MovieBox player. The correction restores Watchmode metadata and VidSrc playback as separate responsibilities.

Catalogue loading has a visible 20-second deadline and Retry state. Metadata network requests are bounded and no longer hold a global lock during network I/O. Recommendations use Watchmode's similar-title metadata. Poster and cast recovery supports the verified public CDN used by saved catalogue entries, with an exact image-host allowlist, byte limit and no redirects.

Live checks confirmed Watchmode authentication, verified TMDB IDs, 32 homepage entries, eight recommendations and a cast-photo JPEG. Embedded playback and native-device behavior must be assessed separately; metadata success does not prove video playback.

Saved entries, preferences and playback history remain on the device. Entries from the temporary catalogue are retained; search for their current version if they lack a verified playback ID.

```sh
npm run typecheck
npm run lint
npm test
python -m unittest discover -s backend/tests
```

EAS profiles and native splash configuration are unchanged. No native build is required for this routing correction.

## Android fullscreen rotation

The fullscreen correction requires a new Android binary. During prebuild, `plugins/withWebViewFullscreen.cjs` applies the reviewed WebView 13.16.1 callback change: force sensor landscape on entry, preserve the prior native orientation policy, and notify the existing React Native fullscreen controller on entry/exit. The wrapper's DOM event remains a fallback. Expo Go cannot include this native patch; reloading its QR alone will not enable the correction. Player URLs and language/subtitle/quality controls are unchanged.

## International discovery and image caching

Discovery now includes Bollywood (Hindi films and series), Hollywood (English-language films), Korean Dramas (Korean drama series), International Movies, Japanese Anime, and Trending Worldwide. Existing categories remain available. These use the configured Watchmode metadata API's primary-language and genre filters; they do not indicate available dubbed audio. Watchmode accepts original-script and translated title searches, including Korean and Japanese. No TMDB credential or metadata-provider migration is required.

Collections are cached in memory for five minutes, isolated by category and page. Refresh bypasses the collection cache. Spotlight prefers complete rated backdrops, uses bounded TMDB w780 images, prefetches the next slide, and uses Expo Image memory/disk caching with a short fade and a gradient fallback. Successful CDN recovery is remembered during the app session.

App-owned player controls use the shared coral/purple theme with larger touch targets. Public-file playback supports real brightness changes that restore the previous setting on exit; PiP is shown only when the device supports it. Next Episode appears only when another episode exists. The nonfunctional Download action has been removed. VidSrc's embedded controls, supported track options, URLs, and fullscreen architecture are unchanged; the app does not fabricate or remotely control unsupported embedded options.

`expo-image` and `expo-brightness` were added with Expo's SDK-compatible installer. Installed APKs require a new native build to include these modules. Android JavaScript export is a compilation check, not a replacement APK or physical-device test.

## Audio language capabilities

VidSrc remains the default embed. The configured VidSrc and VidLink adapters document playback/resume URLs and progress events, but their public movie/TV embed contracts do not expose audio-track enumeration or selection commands. The audio menu reports this as unknown availability, never a confirmed missing dub. An on-demand capability check never starts a second video, changes the active provider, or invents track options. No automatic cross-provider dub switch is enabled without a verified track API. Movie metadata languages and VidLink's separate MAL anime sub/dub route are not evidence of selectable dubbed audio for a TMDB movie or TV episode.

Native public-file playback uses the engine's default audio on a new source, listens for delayed track updates, preserves separately identified commentary/alternate tracks, and normalizes ISO language aliases. User-requested changes use expo-video's track API with duplicate-request protection, position/subtitle preservation and rollback on setter errors. Saved language preferences are retained but are no longer forced onto a new title.

Review references: https://vsembed.ru/vidsrc/docs/ and https://vidlink.pro/. A native development build does not make an unsupported embedded audio API available. These JavaScript changes add no native dependency; the earlier custom Android fullscreen patch still requires Cinewave's Android binary rather than Expo Go.
