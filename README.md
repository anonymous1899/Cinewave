# Cinewave

Expo SDK 57 mobile app with a MovieBox backend and public Internet Archive support. Saved titles, history and preferences remain on the device. Previous catalogue entries are preserved; find them again in Search because provider IDs differ.

## Setup

1. Run `npm ci`.
2. Optionally copy `backend/.env.example` to `backend/.env`. Empty `MOVIEBOX_TOKEN` uses the existing adapter's normal guest initialization. An authorized account session can be configured with `MOVIEBOX_TOKEN` and optional `MOVIEBOX_USER_ID`. Never commit tokens or expose them in `EXPO_PUBLIC_` variables.
3. Run `npm run backend`. The launcher downloads the pinned MovieBox adapter and starts `backend.moviebox_server:app` on port 8000.
4. Set `EXPO_PUBLIC_API_URL` in the root `.env` to your actual reachable backend address, then run `npm start`. The phone must reach the backend separately from Metro. No address is guessed or hardcoded.

Expired configured credentials produce a connection error with Retry. The bundled stale guest session returned 401, but normal guest initialization refreshed it and catalogue requests succeeded. In the live check, The Terminal List exposed original, Hindi, Kannada, Malayalam, Tamil, Telugu, Spanish and Portuguese versions. Ordinary play-info requests for both original and Hindi S1E1 returned the known discontinued-version notice rather than the episode. Dubbing metadata is confirmed; usable playback is still blocked upstream. No restricted-stream recovery was attempted.

## Playback

The native player is the default. The Audio Language selector uses real dubbed subject IDs and resource IDs from detail responses, forwards the selected identifiers, and retains playback position. In-file switching uses tracks exposed by the player. No languages are invented.

Only ordinary play-info URLs are used. Protected URL metadata is never decoded or reconstructed. The legacy stream-recovery, download, proxy and external-player routes are not exposed. The known discontinued-version clip is rejected.

Modular embedded-provider components remain available for future integrations, but the app does not route to them by default. Internet Archive, public cast portraits and bounded artwork recovery are preserved. Playback needs verification with a current provider session and a physical device.

## Checks

```sh
npm run typecheck
npm run lint
npm test
.backend/.venv/Scripts/python -m unittest discover -s backend/tests
```

Expo Go owns its pre-app splash. Verify the custom native splash in a development build. EAS profiles remain in `eas.json`; this backend change does not require a native build.
