# CleanPlay

CleanPlay is a text-only Spotify companion for iPhone and desktop. [Play in CleanPlay](https://mvdnest.github.io/cleanplay/?player) to listen without opening Firefox or the Spotify website for each song. [Web mode](https://mvdnest.github.io/cleanplay/?web) remains available separately. CleanPlay renders no album covers or artist images.

## Listen inside CleanPlay

1. Open **Play in CleanPlay**. To use this layout on future normal launches, enable **Always start in CleanPlay** during setup or in Settings. This replaces an earlier web-mode preference in this browser.
2. If you are signed out, connect your Spotify Premium account using your app's Client ID. Spotify handles authorization on its own page and returns you to CleanPlay.
3. Choose **This device** on Listen if another speaker is selected. Use Search to find music or paste a Spotify track, album, artist or playlist link. Select the song to play it.
4. Open **Library** for recent music, liked songs and playlists. **Saved** holds the separate Listen Later list on this device.

This mode uses Spotify's [Web Playback SDK](https://developer.spotify.com/personal/documentation/web-playback-sdk) and Web API. The complete Spotify website cannot be framed here. Podcast and audiobook links, Spotify-only mixes and playlist editing still require Spotify. CleanPlay cannot control what Spotify shows during sign-in or what iOS displays on its lock screen.

## Spotify Web on iPhone

1. In Firefox, turn on **Menu → Settings → Block Images → Done**. This is a browser-wide preference. [Mozilla instructions](https://support.mozilla.org/en-US/kb/hide-images-firefox-ios)
2. Open [CleanPlay Web](https://mvdnest.github.io/cleanplay/?web) in Firefox. From a different iOS browser, you can enable **Open Spotify links in Firefox**. If iOS opens the app, copy the link and paste it in Firefox.
3. Open Spotify, search or choose a saved item. Sign in and press Play on Spotify's site. Choose **Start CleanPlay in web mode** to skip connected-player startup in this browser on future launches.

Web mode needs no developer app and makes no Spotify API requests. The connected player's **Web** tab shares the same shortcuts while the existing session remains active. Link sharing transfers neither sign-in nor playback state. Spotify can show artwork outside CleanPlay. [Spotify lists Chrome and Safari on iOS](https://support.spotify.com/us/article/web-player-help/), so Firefox playback can vary.

## What plays next

For Spotify's own similar-song recommendations, enable **Profile → Settings → Autoplay** in the Spotify desktop app and start playback on Spotify Web. You can also open a song in Spotify and choose **… → Go to Radio** where available. [Spotify Autoplay](https://support.spotify.com/us/article/autoplay/) · [Spotify Radio](https://support.spotify.com/us/article/spotify-radio/)

In [CleanPlay](https://mvdnest.github.io/cleanplay/?player), choose what follows an individual Search result, a pasted track link or a single saved song. The selector beside Search and **Settings → After a song** share the same preference in this browser. Changing it affects the next selection.

- **Artist mix** is the default. CleanPlay starts your song first and queues up to 20 shuffled songs by the artist and a collaborator, where available. It uses Spotify catalogue searches and skips duplicate titles and unavailable tracks. If there are no matches, it falls back to the album where possible.
- **Album order** starts at your selection in the original album where available.
- **Spotify only** sends your pick and any manually queued songs. The device decides whether Spotify Autoplay continues. Spotify's [personal API restrictions](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api) prevent CleanPlay from requesting the same personalized recommendations as Spotify Radio.

Your manual queue takes precedence over automatic suggestions. Choosing a track directly on an album or playlist keeps its original context. Listen Later lists, Liked Songs and Recently Played continue through the available songs from your selection, up to 50 per start. Check **Coming up** or **Queue** for the actual order Spotify reports. Turn off Repeat track if one song keeps repeating. Spotify controls what happens after the last item.

## Highlights

- In-browser playback through Spotify's Web Playback SDK (Premium required); the Spotify phone app is not required
- Optional remote control for another Spotify Connect device
- Automatic playback targeting: use an active/sole Connect device, otherwise prepare this browser from the user's Play tap
- Search, Now Playing, queue, opt-in lyrics, device selection, and a sleep timer
- Persistent mini-player when browsing away from Now Playing
- Local, text-only **Listen Later** for tracks, albums, artists, and playlists, with JSON export/import between browsers
- Spotify library content loads only when its section is opened
- Responsive desktop sidebar and iPhone bottom navigation, modest icons, accessible controls, and native scrolling
- Optional Safari shortcut help in Settings, plus a standalone PWA and an offline app shell; no automatic PWA warning above the player
- Wake/reconnect handling for expired access tokens and short-lived Spotify SDK device IDs
- Preserve healthy players through backgrounding; replace a player only when playback/device evidence requires it
- Existing-player controls do not transfer or pause audio behind the scenes; cold local sessions show Play until this browser has a player
- Local, redacted diagnostics that can be copied for troubleshooting

CleanPlay does not download music and cannot play while offline. The service worker caches only the app shell.

## Connected playback on iPhone

Use CleanPlay in **Safari** for longer listening. In the user's September 7, 2026 comparison, Safari advanced to the next song while the phone was locked; the standalone home-screen app waited until unlock. This is evidence for that device/session, not a guarantee for every iOS version or background condition.

You can keep one-tap home-screen access on iOS 26:

1. Open CleanPlay in Safari and choose **Share > Add to Home Screen**.
2. Turn **Open as Web App off**, then add the shortcut. Use Safari as your default browser.
3. Open the shortcut and start playback with a real tap.

Apple documents this switch as creating a browser bookmark even when the website supports standalone mode. Changing the manifest alone does not override the user's choice. [WebKit's iOS 26 guidance](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados)

Keep the old icon until you have exported its Listen Later list. Safari and the standalone app may use separate storage, so Safari may need its own sign-in and saved-list import. Settings contains the shortcut instructions and a safe Copy CleanPlay link action.

The standalone option remains available, but CleanPlay cannot promise uninterrupted locked-screen playback there. It leaves Spotify's player in charge of natural track transitions and does not add fake audio, background polling, or automatic rebuild loops. A long hidden period alone no longer retires an otherwise healthy player; pauses never activate or transfer the local player. Other Spotify Connect devices remain optional, not a requirement.

## Optional connected-player setup

1. Create or open an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Add CleanPlay's exact HTTPS address as a redirect URI. The trailing slash matters for the GitHub Pages deployment.
3. On Spotify's [Personal tier](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers), add any permitted listener under User Management. The owner needs Premium.
4. Choose **Play in CleanPlay** and enter the app's public Client ID. Never put a Spotify Client Secret into this browser-only app.
5. Leave the optional account field blank to lock CleanPlay to the first connected account, or enter a known Spotify account ID. This local guardrail supplements Spotify authorization. Changing the account requires clearing that site's data.

Spotify's Web Playback SDK requires the `streaming`, `user-read-private`, and `user-read-email` authorization scopes. CleanPlay requests all three for SDK compatibility but never accesses, displays, persists, or logs the email address.

The deployed app's setup screen walks through the same process.

## Listen Later and diagnostics

Listen Later is stored only in this browser under `cp_saved_v1`. It is intentionally separate from the Spotify library: there is no automatic account sync, and clearing site data removes that browser's list.

Use **Export list** before changing browsers or clearing site data, then **Import list** in the destination browser. The JSON file contains saved music names and Spotify addresses, but no account credentials or artwork. Keep it private if you consider your listening list private. Imports accept only the CleanPlay backup format, enforce a 1 MiB file limit and 300-item list limit, validate Spotify addresses, and merge without deleting existing entries. Newer saved entries win; equal timestamps preserve the destination's entry. Items that cannot fit are reported. Export/import does not transfer sign-in, diagnostics, the playback queue, or audio files.

Diagnostics are stored locally under `cp_diag_v2`. Entries are bounded and redacted: they record operational events, command classes, route generations, suspension/latency buckets, browser-versus-standalone mode, playback-progress outcomes, and status codes—not access tokens, refresh tokens, authorization codes, device IDs, Spotify URIs, searches, music names, or personal account data. Nothing is uploaded automatically. Use the Settings controls to copy or clear the log when troubleshooting. Lyrics are also opt-in: only opening the Lyrics panel sends the current title, artist, album, and duration to LRCLIB.

## Album-art boundary

CleanPlay itself never renders Spotify artwork. Brand icons used to install the PWA are not album art. When playback runs through Spotify's native app or embedded SDK, iOS owns the lock-screen media card and may show Spotify-provided album art; a web PWA cannot reliably suppress that metadata. This does not cause artwork to appear inside CleanPlay.

## Project layout

- `index.html` - application markup and client-side playback/UI logic
- `app.css` - responsive interface styles
- `library-backup.js` - pure, bounded text-only Listen Later export/import helpers
- `manifest.webmanifest` - install metadata and icon declarations
- `sw.js` - tightly scoped app-shell caching
- `icons/` - CleanPlay brand icons
- `PROJECT.md` - architecture, API notes, and maintenance guide
- `tests/` and `package.json` - dependency-free deterministic regression checks (`npm test`)
- `tools/analyze-diagnostics.mjs` - offline summary of a copied diagnostic export (`npm run analyze:diagnostics -- <file>`)

There is no build step. GitHub Pages serves the repository as static files.

## Current platform notes

Spotify changed Development Mode APIs in 2026. New generic library endpoints (`/me/library`) replace the old content-specific save/follow writes, and playlist item endpoints use `/items` instead of `/tracks`. CleanPlay does not write to the Spotify library; its Listen Later feature remains local. See [PROJECT.md](PROJECT.md) for compatibility details and official migration links.

Spotify access tokens last about one hour. Refresh tokens now expire six months after the original authorization, including existing apps from July 20, 2026. CleanPlay retries temporary refresh failures without destroying the local session, but an `invalid_grant` response requires signing in again.

## Design approach

Question the implementation requirement before adding machinery: the goal is reliable, one-tap, artwork-free listening, not standalone mode at any cost. Prefer the user's demonstrated Safari path, remove time-based player retirement and unnecessary library requests, keep one playback owner, and verify small recovery changes independently from visual changes. A native wrapper or backend is not assumed to solve browser suspension; Spotify's supported native iOS SDK requires the Spotify app.
