# Cinewave

Cross-platform React Native app built with Expo SDK 57. Cinewave uses a local FastAPI backend for catalogue metadata and a modular third-party embedded player for movies and series. Internet Archive titles use the native video player when a public compatible file is available.

## Current features

- Midnight-plum, coral and lavender theme, custom logo, dark native splash and animated in-app loading screen.
- Featured carousel mixing films, series and genres, with manual navigation and refreshed selections.
- Discover collections, genre browsing and suggested searches, without provider tabs.
- Movie taps open playback directly; synopsis, cast portraits and recommendations appear below the player.
- Native rotation control, season/episode selection, retry handling and saved playback progress.
- Device-local watchlist and Your space shortcuts, library counts and connection checks.
- Artwork recovery using smaller images and a restricted backend fallback for the existing TMDB/Wikimedia image hosts.

## Playback limitations

The default adapter is VidSrc, defined in `src/providers/embedded.ts`; VidLink remains available as an alternative implementation. Catalogue IDs and TMDB playback IDs are kept separate. Watchmode supplies metadata, not video streams.

The integration loads public embeds only. It does not extract protected video streams or bypass access restrictions. The provider rejects iframe sandboxes, so embeds are unsandboxed. Native WebView navigation filters and popup interception remain enabled; web previews rely on browser popup protections.

Autoplay is requested, but the provider may still require its own Play tap. Audio-track switching and subtitle Off commands are not exposed by the current embed API. These controls remain unresolved at app level and depend on the embedded player's menu. The former help button has been removed. The mobile fullscreen control requests landscape orientation; exiting returns to portrait. The embedded player retains its own controls. Physical-device playback, rotation and provider menus still need verification. A successful APK build does not guarantee third-party content availability.

Cast portraits use matching public Wikipedia biographies; tapping a portrait opens its credits. Missing photos retain initials. Downloading embedded streams is not implemented.

## Setup

Requirements: Node.js 22.13+, Python 3.10+, and Expo Go supporting SDK 57.

1. Copy `backend/.env.example` to `backend/.env` and set `WATCHMODE_API_KEY` locally.
2. Run `npm ci`.
3. On Windows, run `npm run backend` and leave it running.
4. In another terminal, run `npm start` and scan the QR code.
5. Enter `http://YOUR-COMPUTER-LAN-IP:8000` in the app. The phone and computer must be on the same reachable network.

The API key belongs only on the backend. Never place it in an `EXPO_PUBLIC_` variable or commit `.env` files. Caches, installed dependencies and generated native/build files are excluded from Git.

For macOS/Linux:

```sh
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
python -m uvicorn backend.watchmode_server:app --host 0.0.0.0 --port 8000
```

Browser preview: `npm run web`, using `http://localhost:8000` as the backend. Android emulator: `http://10.0.2.2:8000`. An Expo tunnel does not tunnel the backend. An optional `EXPO_PUBLIC_API_URL` points development builds at the current backend; saved private-network addresses migrate to it during development.

## Build

EAS profiles are in `eas.json`:

```sh
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest build --platform ios --profile production
```

These commands require an Expo account and appropriate signing configuration. A local ARM64 Android test APK has also been built and signature-checked; generated APKs are distributed separately from source. The local APK uses test signing, not an app-store release identity. Use an HTTPS backend with appropriate access controls for deployment.

Expo Go controls its own pre-app startup screen. Inspect a compiled APK for the custom native splash. Native-module changes require a new APK build. Generated Android and iOS files are managed by Expo prebuild. The Windows CMake configuration plugin supports a short `CINEWAVE_CXX_DIR` for deeply nested checkouts.

## Verification

```sh
npm run typecheck
npm run lint
npm test
python -m unittest discover -s backend/tests
```

Latest checks: 20 JavaScript tests and 18 Python tests passed; TypeScript passed and lint reported no errors. Real poster and cast-image fallback requests returned image bytes successfully. The Android ARM64 APK built successfully and its package was checked for expected features and exclusion of the configured API key. Phone and browser visual verification remain separate from those checks.

`python scripts/package-source.py` creates a source ZIP excluding secrets, caches, virtual environments and installed dependencies.

## Structure

- `App.tsx`: navigation, saved library, direct playback entry and Your space.
- `src/Home.tsx`, `src/Discover.tsx`, `src/spotlight.ts`: catalogue browsing.
- `src/EmbeddedWatch.tsx`, `src/EmbedSurface*`, `src/providers/embedded.ts`: embedded playback.
- `src/Watch.tsx`: native playback for public Archive files and the retained legacy adapter.
- `src/ArtworkImage.tsx`, `src/CastMember.tsx`: artwork recovery and cast portraits.
- `backend/watchmode_server.py`, `backend/discovery.py`: cached metadata and recommendations.
- `backend/artwork.py`: bounded image-only fallback, with an explicit host allowlist and no redirects.
- `backend/archive_source.py`: public Internet Archive catalogue integration.

The legacy MovieBox backend launcher remains for reference. It previously returned a discontinued-version notice instead of requested movies; the app rejects the confirmed notice asset.

## Latest player layout update

Player details now include working Add to list and Share actions, episode selection before cast, and a For you section with fallback catalogue suggestions and visible retry states. Mobile artwork tries the restricted backend image endpoint first; failed portrait lookups can be retried. Expo was restarted with a cleared cache. These mobile changes still require physical-device verification; the downloadable APK predates this update. Dub switching and embedded-stream downloads remain unavailable through the current provider API.
