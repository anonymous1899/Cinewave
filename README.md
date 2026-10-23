# Cinewave — Watchmode edition

Android and iPhone discovery app built with React Native and Expo SDK 57. The current default backend uses [Watchmode](https://api.watchmode.com/docs) for title information, artwork, search, and streaming-provider links.

**Watchmode does not provide video streams.** The app's **Where to watch** button opens a provider's website. Provider subscriptions, rentals, purchases, and region restrictions still apply. This integration does not enable full-movie playback inside Cinewave.

## Included

- Cinema-club design: lime accents, serif titles, a film-ticket feature card, numbered collections, and floating navigation.
- Five selectable featured titles with artwork; movie, series, rating, and animation browsing.
- Search, title details, synopsis, year, rating, and runtime where provided.
- Viewing options grouped by the regions returned for your account, with service names and subscription/free/rent/buy labels.
- Device-local saved titles. Older MovieBox entries remain saved; search in Watchmode to find their matching new catalogue entry.
- A server-side API key, requests authenticated using `X-API-Key`, and a persistent SQLite response cache.
- SDK 57 dependencies to match the user's installed Expo Go.

## Run on this computer

Requirements: Node.js 22.13+, Python 3.10+, and Expo Go supporting SDK 57.

```powershell
npm ci
npm run backend
```

The backend launcher uses an existing local Python environment when present, otherwise creates `backend/.venv`, installs `backend/requirements.txt`, and starts the Watchmode adapter on port 8000. Leave that terminal running.

In another terminal:

```powershell
npm start
```

Keep the phone on the same Wi-Fi as the computer and scan the Expo QR code. In Cinewave enter `http://YOUR-COMPUTER-IP:8000`. At verification time this computer's address was `10.127.200.226`, so the backend address was `http://10.127.200.226:8000`. Wi-Fi addresses can change.

On Android Emulator use `http://10.0.2.2:8000`. Browser preview uses `http://localhost:8000`. `npm run web` opens the browser build; browser CORS is enabled for localhost port 8081. An Expo tunnel serves the app bundle and does not also tunnel the backend.

If switching from the old MovieBox edition at the same backend address, **reload Expo Go** to discard old screen/session state.

## API key setup on another machine

The source download excludes the configured API key. Copy `backend/.env.example` to `backend/.env` and fill in `WATCHMODE_API_KEY` locally, or set the variable in the backend environment.

The key is used only by the Python backend to call `api.watchmode.com`; it is not included in the Expo configuration, JavaScript bundle, or source ZIP. Do not put the key in an `EXPO_PUBLIC_` variable.

## macOS / Linux

```bash
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
python -m uvicorn backend.watchmode_server:app --host 0.0.0.0 --port 8000
```

Create `backend/.env` first as described above. Start Expo in a separate terminal with `npm start`.

## API use and caching

The adapter uses `/list-titles`, `/title/{id}/details`, `/search`, `/title/{id}/sources`, and `/genres`. It maps responses to the mobile app's common title format and adds `provider: watchmode` to prevent treating provider links as video URLs.

- The initial home collection requests 12 popular titles, then title details for artwork. These detail calls consume Watchmode credits on the first load.
- Titles and search responses are cached for 24 hours; viewing options for six hours; genre definitions for seven days.
- Cache hits do not call Watchmode. Simultaneous duplicate requests are coalesced by a lock.
- Search waits 800 ms and requires at least two characters; up to eight results receive detail enrichment.
- The movie/series/rating tabs reuse the popular-title collection; rating order is within that collection, not a global ranking.
- Animation uses Watchmode's declared Animation genre ID, looked up from `/genres`.
- Region chips reflect returned viewing options. No user country is inferred and no region is forced outside the account's enabled regions.
- Cache files are stored under `backend/.cache` and excluded from Git and the ZIP. Clear that directory while the backend is stopped if you change to an API key with different region permissions.

Watchmode supplies third-party image URLs; availability and image permissions depend on their sources and your Watchmode plan. Attribution appears in the app.

## Build installable apps

The project includes EAS preview (Android APK) and production profiles. No signed APK or IPA has been generated here. These steps require an Expo account, app identifiers, and platform signing setup:

```powershell
npx eas-cli@latest login
npx eas-cli@latest build:configure
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform ios --profile production
```

Replace `com.cinewave.mobile` in `app.config.ts` with your own identifier before publishing. Use an HTTPS backend for production. Development/preview configurations permit the local HTTP backend. iOS distribution requires the appropriate Apple developer account and signing/distribution setup.

## Verification

- Live Watchmode key validation and title listing succeeded.
- The local Watchmode home endpoint returned 12 titles with 12 posters across three shelves.
- TypeScript and ten mobile API/normalization tests pass.
- Five Python tests cover title mapping, source-link validation, caching, expiry, and refusal to present provider links as streams.
- SDK 57 Android, iOS, and web bundle exports pass.
- Physical-phone provider handoff and provider subscription flows require device/account testing.

Run checks:

```powershell
npm run typecheck
npm test
python -m unittest discover -s backend/tests -v
npx expo export --platform all
```

Generate the source ZIP with `python scripts/package-source.py`. The packaging script excludes `.env`, caches, virtual environments, and dependencies, and checks the archive does not contain the configured key.

## Files

- `App.tsx`: navigation, search, details, and local saved titles.
- `src/Home.tsx`: feature selector and collections.
- `src/WhereToWatch.tsx`: Watchmode provider options, region filters, and browser handoff.
- `src/api.ts`, `src/catalog.ts`: requests, normalization, provider awareness, and types.
- `src/theme.ts`: shared colors.
- `backend/watchmode_server.py`: API-key handling, Watchmode requests, normalization, and SQLite cache.
- `scripts/start-watchmode.ps1`: current default backend launcher.

## Legacy MovieBox integration

The old reverse-engineered backend remains available through `npm run backend:moviebox` for reference. It was found to return a shared 23-second discontinued-version clip instead of requested movies/episodes. Consistent version metadata and explicit resource selection did not restore the affected episode. The app rejects the confirmed notice asset. The native player in `src/Watch.tsx` is retained for that legacy adapter, but the current Watchmode flow opens providers instead.

Direct full-movie playback, downloads, casting, account login, cloud synchronization, and app-store publication are not part of this Watchmode integration.

The Expo/React Native tooling audit previously reported 22 transitive advisories (15 high / 7 moderate). Its automatic suggestions downgrade to incompatible old SDK versions, so those changes were not applied. Review SDK/tooling advisories and public-backend authentication/rate limits before production distribution.

## Internet Archive
The Classics category browses Internet Archive feature films. Discover opens with catalogue collections and genre browsing; searching within Classics searches the Archive catalogue. Archive titles use public MP4 files in the built-in player, retain watch progress, and show the uploader's rights statement and original item link. Restricted/private files are excluded. Some uploads may have no compatible MP4 or may become unavailable. No Archive API key is required. Metadata documentation: https://archive.org/developers/md-read.html

## VidLink embedded player
Watchmode catalogue titles now retain a separate `tmdbId` and `tmdbType`; Watchmode IDs are never used as TMDB IDs. Existing saved titles refresh their detail metadata when opened. Missing TMDB mappings show an error with a link back to existing provider options. Internet Archive titles retain their original native MP4 player.

The replacement point is `src/providers/embedded.ts` (`EmbeddedProvider` and `streamingProvider`). Current documented routes, checked 2026-10-22: `https://vidlink.pro/movie/{tmdbId}` and `https://vidlink.pro/tv/{tmdbId}/{season}/{episode}`. Source: https://vidlink.pro/

Native Android/iOS use React Native WebView 13.16.1 (Expo SDK 57 compatible). Web preview uses an iframe. The app loads the public embed only: it does not scrape, proxy, download, extract streams, spoof origins, or bypass provider restrictions. Fullscreen video, JavaScript and DOM storage are enabled. Top-level navigation stays on the provider HTTPS origin; popup windows and file access are disabled. HTTPS mixed-content protections remain enabled.

The player handles document/network HTTP errors, load timeouts, native WebView process termination, and VidLink's documented failure redirect. Errors rendered inside a cross-origin provider player remain under VidLink's control. Retry remounts the native view. Documented PLAYER_EVENT messages are checked against the active TMDB ID, media type, season/episode, and valid playback time before saving progress.

TV season/episode metadata comes from the existing Watchmode backend. If it is unavailable, the player accepts explicit positive season and episode numbers. No episodes are fabricated. Existing homepage, search, My List persistence, navigation, and catalogue IDs are retained.

### Build and verify Android
A fresh APK build is required to include the WebView native module; an old installed APK does not gain native modules by reloading JavaScript. Expo Go is not APK validation.

Cloud build: `npx eas-cli@latest build --platform android --profile preview` (requires your Expo account). The preview profile generates an APK. Keep the backend running and enter its reachable LAN/HTTPS address in the existing connection screen; localhost on a phone is the phone itself.

On an Android device, verify: movie opens with its TMDB ID; TV season/episode changes reload the correct embed; fullscreen enters/exits; Back closes the player; airplane mode shows retry; reopening the same episode resumes after a documented progress event; provider playback restrictions remain visible. Third-party content availability is not guaranteed by successful compilation.

Windows local builds use `plugins/withWindowsNativePaths.cjs` to hash long CMake object paths. Set `CINEWAVE_CXX_DIR` to a short, writable directory before running Gradle if the checkout is deeply nested. The plugin is applied through Expo prebuild; generated Android files do not need manual edits. Linux EAS builds keep their standard native paths.

## Current playback and discovery (VidSrc)
The default streaming provider is VidSrc at https://vsembed.ru, using the current documented movie and TV iframe endpoints: https://vsembed.ru/vidsrc/docs/. Native Android uses React Native WebView containing an iframe, with fullscreen, loading timeout, retry and validated progress events. No media URLs are extracted. Tap the provider play button to start; availability remains controlled by the provider.

Home includes a featured carousel, separate movie/series shelves, genre tabs and paged See all collections. Title details include related Watchmode titles. Existing search, saved titles, progress storage and bottom navigation remain. The Where to watch screen has been removed from playback. Watchmode remains the metadata backend and its key stays on the server.

## Cinewave visual identity
The app now uses a midnight-plum background, coral actions and lavender accents, with a custom crescent-and-wave icon. `assets/brand-mark.png` is the transparent mark and `assets/icon.png` is the launcher icon. Expo splash configuration generates the matching native launch screen.

The playback screen includes the synopsis, runtime, rating, and cast/character names from the cached `/credits/{id}` endpoint. Cast loads independently of the video. The app interface uses Cinewave branding; the third-party embed still controls its own content and controls.

Development startup migrates a saved private-network backend address to `EXPO_PUBLIC_API_URL` when supplied. Set it to the current computer LAN address before starting Expo. App storage loading has a bounded timeout. Expo Go cannot reproduce every native splash-screen property; inspect the compiled APK for the final launch experience.

Playback now includes clickable related-title recommendations and independently loaded cast portraits. Portraits use matching public Wikipedia biographies and Wikimedia thumbnails; tapping a portrait opens its source/credits. Missing photos retain initials. The provider rejects iframe sandboxes, so the embed is unsandboxed. Android and iOS retain WebView navigation filtering and new-window interception. Browser previews rely on browser popup protections and cannot enforce the same native policy.

## Player and browsing updates

- Tapping a title opens playback directly, with synopsis, cast and recommendations below it. Autoplay is requested, but the embedded service may still require its own Play tap.
- The native player has a rotate button and restores the previous orientation when closed. Rebuild the APK after changing native modules; Expo Go controls its own pre-app startup screen.
- The dark launch theme includes native SystemUI configuration and an animated in-app brand screen.
- Artwork retries a smaller image and then uses the backend public-image fallback. That endpoint permits only the existing TMDB/Wikimedia image hosts, disallows redirects, limits response size, and never proxies video. Missing cast portraits retain initials.
- Featured titles mix collections and change their starting selection on refresh. Discover has genre browsing and suggested searches; Your space has library shortcuts and a connection check.
- Audio-track switching and subtitle Off commands are not exposed by the current embed API. The help button is guidance, not an audio selector. These controls still require the embedded player's own menu; their availability has not been verified on a physical phone.
