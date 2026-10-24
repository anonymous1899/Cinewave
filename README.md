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
