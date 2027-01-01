# CleanPlay

[CleanPlay](https://mvdnest.github.io/cleanplay/) is a Spotify player for iPhone and desktop. Search, browse and play music inside CleanPlay without album covers or artist images.

## Listen inside CleanPlay

1. Open CleanPlay and connect your Spotify Premium account using your app's Client ID. Spotify handles sign-in and returns you to CleanPlay.
2. On **Listen**, choose **This device** to play on your phone or computer, or select a Spotify Connect device.
3. In **Search**, enter a name or paste a Spotify track, album, artist or playlist link. CleanPlay displays the song or opens the details in the app. Tap a song or **Play all** to start.
4. Open **Library** for recently played tracks, liked songs and playlists. **Saved** holds your separate Listen Later list in this browser.

Starting with v4.5.0, every CleanPlay bookmark opens the same player. Old startup preferences are ignored. You can keep your existing sign-in and Listen Later list.

## Like a song on Spotify

Tap **♡ Like** on **Listen** or the heart beside a track. A filled pink heart means Spotify confirmed the song is in **Liked Songs**. Tap the filled heart to remove it. You can check the list in **Library**.

If your existing sign-in has read-only access, tap **Allow on Spotify** and approve the request. Reconnecting may pause playback. CleanPlay reopens the selected song when you return in the same tab and account. Tap the heart again to confirm. Choosing **Not now** keeps your existing session.

The **+ Listen later** button saves to **Saved** in this browser. You can use either button or both for the same track.

## Visuals

Choose **Visuals** on Listen or on the connection screen. You can [try Visuals](https://mvdnest.github.io/cleanplay/?visuals) without signing in. Choose **Aurora** for flowing ribbons, **Orbit** for a ring of light or **Pulse** for animated columns.

Drag to reshape the scene. Tap the canvas to hide or restore the controls. Use **1×** to cycle through speeds, **Freeze** to hold the current frame and **Animate** to resume. The player controls below the scenes still control your music. Close the view with **×** or Escape.

The animations use their own clock, independent of sound, song timing and track changes. They need no microphone or artwork. CleanPlay remembers the scene, speed and motion setting in this browser. With Reduce Motion enabled the view starts still.

## What plays next

Choose what follows an individual Search result, a pasted track link or a single saved song. The selector beside Search and **Settings → After a song** share the same preference in this browser. Changing it affects the next selection.

- **Artist mix** is the default. CleanPlay starts your song first and queues up to 20 shuffled songs by the artist and a collaborator, where available. It uses Spotify catalogue searches and skips duplicate titles and unavailable tracks. If there are no matches, it falls back to the album where possible.
- **Album order** starts at your selection in the original album where available.
- **Spotify only** sends your pick and any manually queued songs. Spotify Autoplay may continue on supported devices.

Your manual queue takes precedence over automatic suggestions. Choosing a track directly on an album or playlist keeps its original context. Listen Later lists, Liked Songs and Recently Played continue through the available songs from your selection, up to 50 per start. Check **Coming up** or **Queue** for the actual order Spotify reports. Turn off Repeat track if one song keeps repeating. Spotify controls what happens after the last item.

## Highlights

- In-browser playback through Spotify's Web Playback SDK (Premium required); the Spotify phone app is not required
- Optional remote control for another Spotify Connect device
- Automatic playback targeting: use an active/sole Connect device, otherwise prepare this browser from the user's Play tap
- Search, Now Playing, queue, opt-in lyrics, device selection, and a sleep timer
- Persistent mini-player when browsing away from Now Playing
- Local, text-only **Listen Later** for tracks, albums, artists, and playlists, with JSON export/import between browsers
- Spotify hearts for individual tracks, with full lists loaded on demand in **Library**
- Responsive desktop sidebar and iPhone bottom navigation, modest icons, accessible controls, and native scrolling
- Optional Safari shortcut help in Settings, plus a standalone PWA and an offline app shell; no automatic PWA warning above the player
- Wake/reconnect handling for expired access tokens and short-lived Spotify SDK device IDs
- Preserve healthy players through backgrounding; replace a player only when playback/device evidence requires it
- Existing-player controls do not transfer or pause audio behind the scenes; cold local sessions show Play until this browser has a player
- Local, redacted diagnostics that can be copied for troubleshooting

CleanPlay does not download music and cannot play while offline. The service worker caches only the app shell.

## Lock screen on iPhone

CleanPlay sends the song title, artist and album as text through the browser’s Media Session. On some phones, iOS picks the embedded audio player instead and displays “Spotify Embedded Player”.

**Settings → Lock screen → Use Spotify for song titles** lets the embedded player send its own track information and handle media buttons. **Spotify may include album covers.** Leave this setting off for CleanPlay’s text-only mode. If a player is already connected, close and reopen CleanPlay after changing the setting, then select **This device** and play a song. Check the lock screen again after a track change. The choice is stored in this browser. The phone controls what ultimately appears.

## Playback on iPhone

Use CleanPlay in **Safari** for longer listening. In the user's September 7, 2026 comparison, Safari advanced to the next song while the phone was locked; the standalone home-screen app waited until unlock. This is evidence for that device/session, not a guarantee for every iOS version or background condition.

You can keep one-tap home-screen access on iOS 26:

1. Open CleanPlay in Safari and choose **Share > Add to Home Screen**.
2. Turn **Open as Web App off**, then add the shortcut. Use Safari as your default browser.
3. Open the shortcut and start playback with a real tap.

Apple documents this switch as creating a browser bookmark even when the website supports standalone mode. Changing the manifest alone does not override the user's choice. [WebKit's iOS 26 guidance](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados)

Keep the old icon until you have exported its Listen Later list. Safari and the standalone app may use separate storage, so Safari may need its own sign-in and saved-list import. Settings contains the shortcut instructions and a safe Copy CleanPlay link action.

The standalone option remains available, but CleanPlay cannot promise uninterrupted locked-screen playback there. It leaves Spotify's player in charge of natural track transitions and does not add fake audio, background polling, or automatic rebuild loops. A long hidden period alone no longer retires an otherwise healthy player; pauses never activate or transfer the local player. Other Spotify Connect devices remain optional, not a requirement.

## First-time setup

1. Create or open an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Add CleanPlay's exact HTTPS address as a redirect URI. The trailing slash matters for the GitHub Pages deployment.
3. On Spotify's [Personal tier](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers), add any permitted listener under User Management. The owner needs Premium.
4. Enter the app's public Client ID in CleanPlay. Keep your Spotify Client Secret out of CleanPlay.
5. Leave the optional account field blank to lock CleanPlay to the first connected account, or enter a known Spotify account ID. Choose **Connect to Spotify**. Changing the account lock later requires clearing the site's data, so export Listen Later first.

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
- `likes.js` - Spotify Liked Songs status, permission prompts and verified track updates
- `library-backup.js` - pure, bounded text-only Listen Later export/import helpers
- `manifest.webmanifest` - install metadata and icon declarations
- `sw.js` - tightly scoped app-shell caching
- `icons/` - CleanPlay brand icons
- `PROJECT.md` - architecture, API notes, and maintenance guide
- `tests/` and `package.json` - dependency-free deterministic regression checks (`npm test`)
- `tools/analyze-diagnostics.mjs` - offline summary of a copied diagnostic export (`npm run analyze:diagnostics -- <file>`)

There is no build step. GitHub Pages serves the repository as static files.

## Current platform notes

CleanPlay reads the status of visible tracks with `user-library-read` and requests `user-library-modify` to add or remove a single track through `/me/library`. Listen Later stays local. See [PROJECT.md](PROJECT.md) for compatibility details and official migration links.

Spotify access tokens last about one hour. Refresh tokens now expire six months after the original authorization, including existing apps from July 20, 2026. CleanPlay retries temporary refresh failures without destroying the local session, but an `invalid_grant` response requires signing in again.

## Design approach

Question the implementation requirement before adding machinery: the goal is reliable, one-tap, artwork-free listening, not standalone mode at any cost. Prefer the user's demonstrated Safari path, remove time-based player retirement and unnecessary library requests, keep one playback owner, and verify small recovery changes independently from visual changes. A native wrapper or backend is not assumed to solve browser suspension; Spotify's supported native iOS SDK requires the Spotify app.
