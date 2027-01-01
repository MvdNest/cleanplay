# CleanPlay - Project Knowledge

> Personal Spotify control with optional light animations. The app never renders album art or artist imagery.

This document describes the v4.8.0 architecture and the constraints future changes must preserve.

## Deployment

| Item | Value |
|---|---|
| Live app | <https://mvdnest.github.io/cleanplay/> |
| Repository | <https://github.com/MvdNest/cleanplay> |
| Hosting | GitHub Pages, static files from `main` |
| Build step | None |

Allow roughly 60-120 seconds after a push for Pages to rebuild. A service worker can keep an older shell open, so close/reopen the iPhone PWA or hard-refresh desktop when validating a release.

## Product direction

CleanPlay keeps music listings text-only. Music browsing and playback controls stay in the app. Legacy startup parameters and browser launch preferences are ignored. Spotify still handles sign-in, and the player uses Spotify's Web API and Web Playback SDK. Keep the OAuth redirect URL free of query parameters.

1. **Play here:** use Spotify's Web Playback SDK to make CleanPlay itself the playback device. On iPhone without the Spotify app, ordinary Safari is the currently user-verified route for locked-screen track transitions. Let an active SDK queue continue while iOS keeps it alive, preserve the remaining queue locally, and reuse a healthy player after suspension. Require a fresh user-activated registration only when actual playback/device evidence warrants a replacement.
2. **Remote:** optionally control a speaker, computer, car, or another Spotify Connect device.

If exactly one unrestricted Connect device is available, it may be selected even while inactive. If no Connect device exists, an intentional Play tap may prepare the local SDK target. Never send a playback-start request with neither an explicit target nor a currently active Spotify session.

Spotify SDK device IDs are ephemeral session identifiers, not durable preferences. The app must recover clearly instead of routing controls to a remembered device that no longer exists.

### Search and playback continuation

- Search accepts pasted Spotify links for tracks, albums, artists and playlists. Extract the resource type and ID locally, ignoring query strings and fragments. Use the API to display a selectable track or open the in-app detail view. Check the active query and session before rendering. Pasting a link never navigates to another site or starts playback.
- The browser-local `cp_after_song_v1` preference selects `mix` (default), `album` or `spotify` for standalone song picks. Only Search rows, pasted tracks and an isolated saved song request this behavior. Never infer a mix from the end of a playlist, an album, queue replay or session recovery.
- Artist mix uses at most two Spotify catalogue searches under a shared 1.35-second wait budget after device activation. Only matching artist credits and playable tracks are eligible. The selected track, manual queue and up to 20 suggestions go into the existing single playback request. Cancellation checks cover a newer gesture, device target, session and background transition. No background queue refill, recommendation endpoint or playback polling write is used.
- CleanPlay sends one targeted selection to Spotify, preserving a playlist or album offset, the user's queue, or up to 50 songs from the selected list. A single saved track can use a bounded metadata lookup after gesture activation. A newer selection, pause or target change must supersede that lookup. Polling remains read-only. Spotify controls Autoplay after the last song.
- Search, album tracks, playlists, likes and history page only on request. Build local API paths from bounded offsets or numeric history cursors. Never send a bearer token to a response-supplied URL. Queue and Coming up share a guarded snapshot and ignore older responses.

### First-principles decisions

The actual requirements are one-tap access, dependable playback, a useful saved list, and no album art. Standalone mode, automatic rebuilding, extra background work, and a native rewrite are implementation choices, not goals. v4.0 questions those choices first: retain Safari's demonstrated working path, delete time-based/hidden-only player retirement, defer optional Spotify library requests, separate presentation from playback, and keep one owner of natural track advancement. Simplify before adding automation; verify recovery behavior rather than promising it from a new UI.

## Artwork boundary

- Never render Spotify album covers, artist images, playlist images, or show artwork in CleanPlay.
- Do not add `MediaMetadata.artwork`.
- PWA icons are CleanPlay branding, not media artwork.
- Text such as title, artist, album, owner, and duration is allowed.

When Spotify's native app or embedded SDK owns audio, iOS controls the lock-screen/Control Center card and may show Spotify-provided album art. The SDK runs in Spotify's cross-origin context, so CleanPlay cannot reliably override that system metadata. This limitation affects iOS system UI, not the CleanPlay interface.

### Lock screen

The default is text-only. Publish song information on current local SDK events even while hidden. Prefer the local SDK sample when polling and reject older or signed-out responses. Keep the title, artist and album text in the parent Media Session. Restore the original document title on idle and sign-out. Metadata is independent of audible playback confirmation and queue state.

The [SDK option enableMediaSession](https://developer.spotify.com/personal/documentation/web-playback-sdk/reference) is opt-in through the browser-local key cp_spotify_lock_screen_v1. Only the exact value 1 enables it at construction. An existing player keeps its option until recreated. Changing the checkbox must never cause a transfer, reload or audio command. Spotify can publish artwork from its own frame, so disclose the risk before opting in. The [browser chooses the active session](https://www.w3.org/TR/mediasession/#routing). Browser tests cannot establish which title or art iOS will show on hardware.

## Visuals

The optional full-screen dialog runs on a local canvas. Its inputs are viewport dimensions, animation time, scene preferences and pointer gestures. Keep its clock independent of every recording, including play/pause, position and song transitions. The separate transport row follows the main controls. No Spotify data or system audio enters the renderer. See [Spotify Developer Policy, section III](https://developer.spotify.com/policy).

The entry points are Listen, setup and the optional query flag `?visuals`. Keep the redirect URI query-free. The browser stores only scene, speed and freeze preferences in `cp_visuals_v1`. Respect reduced motion, suspend rendering in the background and release the canvas when closed.

## Files and runtime

```text
index.html             App markup and client-side playback/UI JavaScript
app.css                Responsive presentation and interaction styles
visuals.js             Independent canvas scenes, interaction and motion lifecycle
likes.js               Spotify track status, explicit heart actions and permission handling
library-backup.js      Pure, bounded text-only Listen Later portability helpers
manifest.webmanifest   PWA identity, display mode, theme, and icons
sw.js                  Versioned app-shell service worker
icons/                 CleanPlay SVG and PNG install icons
fonts/                 Local Manrope Latin variable font and SIL Open Font License
README.md              Public overview and setup
PROJECT.md             Maintenance reference
```

There is no build step, application backend, or remote CleanPlay database. The browser talks directly to Spotify Accounts, the Spotify Web API, the Web Playback SDK, and LRCLIB for text lyrics.

## iPhone PWA and cache policy

The manifest supplies a scoped start URL, standalone display, dark theme colors, and SVG/180/192/512 pixel icons. The page links the manifest and iOS touch icon, supports safe-area insets, and registers `sw.js`.

On September 7, 2026 the user confirmed that the same locked-screen listening flow advanced automatically in Safari, while the installed home-screen app waited until unlock. Logs showed the standalone surface without corresponding `401`/`404` failures. This narrows the observed problem to the standalone/background path; it does not prove a specific WebKit defect or universal Safari reliability.

Recommend Safari for longer listening. On iOS 26, **Share > Add to Home Screen > Open as Web App off** creates a browser bookmark; with Safari as default, this retains a home-screen icon while opening the working browser path. A manifest change alone cannot override this user-controlled choice. Keep guidance opt-in under Settings and copy only the canonical, query-free app URL. At the user's request, v4.0.3 removes the automatic PWA guidance banner above the player; do not restore it on standalone launches. Do not claim that an ordinary same-origin link necessarily escapes standalone into Safari. Keep the old installation until its saved list has been exported; browser storage and sign-in can differ.

References:

- [WebKit iOS 26 home-screen behavior](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/#every-site-can-be-a-web-app-on-ios-and-ipados)
- [WebKit bug 261858](https://bugs.webkit.org/show_bug.cgi?id=261858) describes a closely matching standalone-versus-Safari transition failure on iOS 16-17; it is precedent, not proof of the user's current iOS cause.
- [Spotify Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk) documents mobile support and iOS autoplay limitations, not a background lifetime guarantee.

The service worker provides an offline **shell**, not offline Spotify:

- Install precaches the same-origin shell, including root/index, `app.css`, `visuals.js`, `likes.js`, `library-backup.js`, manifest, local Manrope font, and CleanPlay icons.
- Navigations are network-first and fall back to canonical cached `index.html`.
- Listed static shell assets are cache-first.
- Cross-origin Spotify/SDK/LRCLIB traffic is never intercepted or cached.
- OAuth/token-like paths and private query keys bypass the cache, so callback URLs and tokens are not persisted there.
- Other same-origin files are not cached unless explicitly allowlisted.
- Activation removes only older CleanPlay shell caches.

Bump `CACHE_VERSION` in `sw.js` whenever the shell changes. The shell may open offline, but auth, search, lyrics, metadata, controls, and audio still need a network.

## Authentication and account lock

CleanPlay uses Authorization Code with PKCE. It stores the public Client ID and temporary verifier locally, exchanges Spotify's callback code for tokens, then calls `GET /me`.

A Client ID is public by design. Never embed a Client Secret in the app, settings, or diagnostics.

Spotify Development Mode is the real access boundary: only the owner and accounts allowed in User Management can authorize, subject to Spotify's current limits. The Development Mode app owner must maintain Premium under the 2026 rules.

The Web Playback SDK requires `streaming`, `user-read-private`, and `user-read-email`. The last scope is requested only because Spotify requires it for SDK authorization; CleanPlay must not access, display, persist, or log the email field. If an older grant lacks an SDK scope, refresh cannot add it: require one complete PKCE reconnection.

If setup's account field is blank, CleanPlay locks itself to the first account that connects successfully. An advanced user can enter a known API account/user ID. This is a local wrong-account guardrail, not a password, encryption layer, or substitute for Spotify authorization. A profile display name and the friendly username on spotify.com are not the API identifier.

Spotify added stable `account_id` in May 2026 and recommends it instead of `id` for account linking. Compatibility logic should accept `account_id` and legacy `id`; new automatic locks should prefer `account_id` when available.

## Token lifecycle (effective July 20, 2026)

- Access tokens last about one hour. Refresh shortly before expiry and retry an API request after successful refresh.
- Deduplicate concurrent refresh calls.
- Network errors, timeouts, and server or other transient responses do **not** invalidate a refresh token. Preserve the session and retry later.
- `400 invalid_grant` means the refresh token is expired, revoked, or invalid. Clear unusable auth tokens and start PKCE authorization again; do not retry that refresh token.
- Refresh tokens expire six months after the original authorization. Access-token refreshes do not extend that lifetime. Enforcement applies to existing apps from **July 20, 2026**.

Official references:

- [Refresh token expiration announcement](https://developer.spotify.com/blog/2026-06-18-refresh-token-expiration)
- [Refreshing tokens](https://developer.spotify.com/documentation/web-api/tutorials/refreshing-tokens)
- [PKCE flow](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow)

## Wake and device recovery

The original iPhone failure was a PWA waking with an access token or SDK device ID that had stopped being valid during lock. Player calls then returned `401`, `404`, `NO_ACTIVE_DEVICE`, or "device not found."

v4.0 recovery follows these rules:

1. Serialize foreground/network recovery so several lifecycle signals cannot race. A foreground or manual retry supersedes work that was suspended while hidden, and every network/recovery attempt is bounded.
2. Refresh authorization first when necessary; do not sign out for a transient failure.
3. Preserve an already-playing SDK queue and player while hidden, but expire its Player API route lease on `hidden`/`pagehide`, persist a recovery plan, and stop hidden polling. Do not disconnect while hidden. On all platforms, elapsed background time, a ready event delivered while hidden, or missing discovery rows alone must not retire the player. Actual `not_ready`, authoritative route failure, or stalled-audio evidence can require a fresh player gesture.
4. Foreground recovery may verify identity, refresh state, and warm the SDK script, but it must not construct an unactivated replacement player. Only a direct user action can do that safely on iOS.
5. On a deliberate local start/resume or Play here gesture, call `activateElement()` synchronously and await its Promise. Rebuild the player in that same gesture if playback/device evidence has made its route unconfirmed or an authoritative loss occurred. Pause is not an activation gesture.
6. Treat the current SDK generation's `ready` event as the source of its device ID. `/devices` is advisory and may lag or retain a retired iPhone registration; two misses are degraded, never synthetic success. After activation, keep playback commands pinned to that exact ID. An explicit Here action transfers with `PUT /me/player` and `play:false`; a Start Playback action probes the ready exact ID first and uses the same bounded transfer-registration window only after a device `404`.
7. Maintain `cp_queue_ledger_v1`, an ordered local ledger of CleanPlay-queued URIs. Use one `/play` URI sequence to restore an explicitly resumed interrupted session or the current item and remaining sequence after an unavoidable replacement.
8. A deliberate selection is a generation-scoped pending intent. The newest selection is the only intent allowed to issue `/play` and never inherits a stale recovery plan. It may retry that same targeted start once, and only after an authoritative device `404` followed by the bounded registration window.
9. A local generation gets one bounded registration window per route epoch. Here and superseding Play clicks share that work, including an exhausted transfer `404` result. A ready, activated SDK generation may receive targeted Start Playback before transfer because Spotify does not guarantee Player API ordering and transfer registration can lag `ready`. If that exact-ID start returns `404`, run one bounded transfer window and retry the intended start exactly once. Transfer failure alone does not retire the player; if the final targeted Start Playback still returns `404`, preserve the intent and offer **Reload player** in the connection banner. A deliberate Play tap can still activate a same-page replacement. Remote targets may retry once after device reconciliation.
10. Treat a Player API success and `paused:false` as accepted/loading, not audible. Retain the latest pending selection until two samples for the expected item show monotonically advancing SDK position; a position-zero or wrong-item SDK must never be labelled Connected.
11. Classify SDK playback errors into redacted categories. Pause on the first error so a failed media load cannot silently burn through the remaining queue.
12. Restart ordinary polling after recovery settles. Polling is read-only: a null/204 state, null `player_state_changed` payload, or paused-at-zero transition is never permission to synthesize `/next` or `/play`.
13. Pause and sleep-timer pause cancel pending start intent and send only the targeted stop. They must not activate audio, construct a new local player, or transfer playback. If the selected local player has no ID, fail safely without stopping an unrelated remote device.
14. Once advancing SDK position proves that the same player continued, clear its old pre-lock recovery snapshot. A later resume must not rewind to the snapshot's previous song or replay its stale remaining queue.
15. Existing-session controls (seek, next/previous, queue, volume, shuffle, repeat, pause) send only their exact targeted request. An expired route lease alone must not trigger a transfer with `play:false`: the September 8 live Edge test confirmed that doing so silently paused healthy audio when seeking after a background return. No current local ID means fail safely, never fall back to a remembered remote target. Only Start Playback or an explicit device transfer runs the registration/transfer handshake. Skip commands supersede older pending starts; stale generation responses cannot invalidate a newer player.
16. A fresh page can receive still-playing metadata from its previous Spotify session before creating a local SDK player. Keep that metadata available, but main and mini controls must both show/dispatch Play, not a Pause against a missing device. Share the effective transport-state decision; retain Pause during healthy natural track transitions.
17. A durable queue written before audible proof can still begin with the remembered current song after an autoplay failure/reload. Cold Resume without an in-memory recovery plan removes exactly one such matching leading entry before prepending the current song. Preserve later repeats, tail order, and authoritative in-memory plans; do not globally deduplicate the user's queue.
18. Reload player is an explicit fallback after completed local Start Playback recovery still ends in `404`; missing discovery rows, transfer-only failure, ordinary control failure, and interrupted recovery do not trigger it. The action validates and saves the exact selected playback body, remaining queue, and position in a short-lived per-tab handoff before reloading. The fresh page requires a new Play tap and never starts this selection automatically. New selection, pause, skip, remote selection, and sign-out cancel the handoff. Never reload automatically or repeatedly replace a player without a user action.

Keep recovery idempotent and visible in diagnostics. iOS still requires `player.activateElement()` during a real tap before in-browser audio starts; automated wake logic cannot manufacture that gesture.

The diagnostic pattern behind v4.0.6 shows local playback succeeding on a fresh page after same-page device recovery returned repeated `404`s. A fresh page both refreshes authorization and recreates the SDK runtime, so the evidence does not distinguish a token issue from SDK runtime state or establish that reload always succeeds. Reload player exposes that observed recovery path without claiming a specific underlying cause or removing sign-in, Listen Later, or the saved playback selection.

Routing invariants:

- SDK IDs belong to one player generation and are never persisted; `ready` alone does not prove Player API routability.
- Track desired target, SDK readiness, audio activation, and successful transfer as separate states.
- Prefer Spotify's currently reported Connect device for remote control.
- Local starts use the current activated SDK generation and probe its exact ID directly. A device `404` triggers one bounded explicit-transfer registration window and one final targeted start retry; `/devices` discovery is never an authoritative gate. Targeted pauses do not run that start handshake.
- `204` playback state means idle, not necessarily failure.
- Player `404` can mean a vanished device or no active session; it is not an auth failure.

## Spotify Web API compatibility (2026)

Spotify changed Development Mode APIs in February/March 2026. Do not restore the obsolete claims or endpoints from older notes.

### Generic library endpoints

The claim that Development Mode cannot save albums or tracks is stale. URI-based generic endpoints replaced old content-specific save/follow operations:

- `PUT /me/library?uris=...` - save/follow supported URIs
- `DELETE /me/library?uris=...` - remove/unfollow supported URIs
- `GET /me/library/contains?uris=...` - check saved state

Appropriate modification scopes still apply. Read endpoints such as `GET /me/tracks` and `GET /me/albums` remain available.

CleanPlay uses the heart for one Spotify track at a time. It [checks saved status](https://developer.spotify.com/personal/documentation/web-api/reference/check-library-contains) for visible tracks in batches of up to 40 using `user-library-read`. The status cache is in memory and clears on sign-out. Only an explicit heart action may [save](https://developer.spotify.com/personal/documentation/web-api/reference/save-library-items) or [remove](https://developer.spotify.com/personal/documentation/web-api/reference/remove-library-items) the selected track with `user-library-modify`. The desired state comes from the displayed heart. Check immediately before writing and verify the result afterwards. Reconcile uncertain results with a read and avoid blindly repeating the write.

Older sign-ins continue to play without the modification scope. Prompt for consent only when the user presses a heart. During this flow `sessionStorage.cp_like_selection` holds the selected URI, account identifier, OAuth state and timestamp. Consume it on return, including failed callbacks. Only reopen the selected track after a successful state and account match within ten minutes. The user confirms the change with a new tap. Listen Later remains independent under `cp_saved_v1`.

### Playlist and response changes

- Use `/playlists/{id}/items`; Development Mode removed the former item-management `/tracks` paths.
- Create playlists with `POST /me/playlists`, not `/users/{id}/playlists`.
- Use `/me/library` to follow/unfollow/check playlists; legacy `/playlists/{id}/followers` is obsolete for Development Mode.
- Playlist response fields changed from `tracks` to `items`, and entry `track` to `item`.
- The [December 2026 changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/december-2026) renames Development Mode to Personal and corrects earlier playlist guidance. Visibility and authorization determine whether accessible user playlists can be read.
- Search defaults to 5 and allows at most 10 results per request; paginate with `offset`.
- Artist top tracks, several bulk/browse/public-user endpoints, and some response fields were removed or restricted.
- Artist details request only the artist metadata. Play all starts the artist context; individual songs remain available through Search. Do not probe the removed top-tracks endpoint.
- Optional email/product/popularity/follower fields may be absent. Handle them safely and honor `429 Retry-After`.

Official references:

- [February 2026 migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide)
- [February 2026 changelog](https://developer.spotify.com/documentation/web-api/references/changes/february-2026)
- [May 2026 account ID change](https://developer.spotify.com/documentation/web-api/references/changes/may-2026)

## Listen Later

Listen Later is a versioned, text-only collection in `cp_saved_v1`:

- Supports tracks, albums, artists, and playlists.
- Stores text metadata and a Spotify URI needed to reopen/play an item; never artwork.
- Relevant rows, Now Playing and detail views can add or remove entries. Saved shows them with type filters.
- Does not change the Spotify library or require a Spotify modification scope.
- Does not sync across devices or isolated browser storage and is lost when its site data is cleared.

Parsing and migration must tolerate malformed or older entries without breaking startup.

### Portable saved-list backups

`library-backup.js` exposes a pure `CleanPlayBackup` API: `serialize(items)` returns JSON, `parse(text)` validates and returns clean items, and `merge(existing, incoming)` returns `{items, added, updated, unchanged, omitted}`. It has no DOM, storage, credentials, or network access. The UI explicitly downloads a file or imports a user-selected file; it writes the saved library only after validation succeeds.

- Envelope: `format: "cleanplay-listen-later"`, `version: 1`, `exportedAt`, `items`.
- Item allowlist: `type`, `uri`, `name`, `subtitle`, `meta`, `durationMs`, `savedAt`; no artwork, credential fields, or arbitrary imported properties.
- Maximum file size is 1 MiB (UTF-8); maximum list size is 300 items. Name/subtitle/meta are bounded to 180/220/220 characters; type and Spotify URI must agree. An optional imported ID must match the URI and is not retained.
- Malformed JSON, foreign formats, unsupported versions, invalid items, and oversized inputs are rejected before writes.
- Merge deduplicates by URI, uses the newer saved timestamp, and preserves the destination entry on ties. Existing entries are not removed to make space; excess new entries are counted in `omitted` and surfaced to the user.
- Exports contain music names and addresses, so they are user data even though they exclude authentication. They transfer neither sign-in nor diagnostics, playback queues, audio, or automatic cross-device sync.

This is the supported way to carry Listen Later from the standalone app into Safari without moving account credentials or deleting the old installation first.

## Local diagnostics

`cp_diag_v2` is a bounded local audit log for intermittent wake/reconnect failures. Useful events include lifecycle/online state, refresh outcomes, redacted API status classes, SDK ready/not-ready/reconnect, route generations, command classes, richer suspension/latency buckets, standalone-versus-browser mode, and whether local playback made real position progress. Older `cp_diag_v1` entries are read for migration until diagnostics are cleared.

Since v4.0.5, successful foreground account/state checks emit `session_refreshed`, with `playbackReadiness` set to `needs_gesture`, `unverified`, `ready`, or `no_device`. This event does not confirm audible playback; only SDK position progress does that. A listed device or remembered track alone cannot confirm a local route. Legacy `resume_ok` entries remain readable, but must not be interpreted as sound resuming. API errors include an allowlisted `request` category and classified failure reason, never an endpoint path, query, identifier, or response message. The analyzer distinguishes interrupted, recovered, exhausted, and unresolved transfer windows; a trailing incomplete attempt is not proof of a completed failure.

Privacy requirements:

- Never log OAuth tokens, codes/verifiers, auth headers, Client Secrets, or callback URLs.
- Do not log search text, Spotify URIs/full IDs, music names, email/display names, or the account-lock value.
- Bound the log and tolerate corrupt storage.
- Nothing is uploaded automatically.
- Settings must provide explicit copy and clear actions; copied output remains redacted.

## Local storage

| Key | Purpose |
|---|---|
| `cp_client_id` | Public Spotify application Client ID |
| `cp_expected_user_id` | Local account-lock identifier |
| `cp_access_token` | Short-lived OAuth access token |
| `cp_refresh_token` | OAuth refresh token; six-month lifetime |
| `cp_token_expires` | Access-token refresh threshold |
| `cp_code_verifier` | Temporary PKCE verifier |
| `cp_recent_queued` | Short-lived recently-queued badges |
| `cp_queue_ledger_v1` | Ordered, short-lived queue used only for local transition/recovery |
| `cp_last_played` | Local resume metadata |
| `cp_search_history` | Recent local searches |
| `cp_saved_v1` | Versioned Listen Later collection |
| `cp_after_song_v1` | Artist mix, album order or Spotify-only continuation |
| `cp_diag_v2` | Versioned, redacted diagnostic log with session-local correlation fields |

Treat OAuth values as sensitive. SDK device IDs must remain session-only. Signing out clears auth; clearing preferences or Listen Later should be a separate explicit action.

`cp_reload_playback_v1` uses per-tab `sessionStorage`, not `localStorage`. It is a validated, one-shot playback handoff written only for the explicit Reload player action. Startup consumes the stored handoff and rejects it if it is more than 10 minutes old; an accepted selection then remains in memory for a deliberate Play tap. It carries the selected playback body and queue/position, never tokens, SDK device IDs, or artwork. Reading the handoff never starts playback; a newer selection, pause, skip, remote selection, or sign-out cancels it.

## Views and iPhone interaction

The responsive UI uses bottom navigation on iPhone and a sidebar on wide screens:

- **Now Playing** - metadata, progress, controls, device state, lyrics, upcoming tracks
- **Search** - tracks, artists, albums, playlists
- **Saved** - local Listen Later collection, type filters and backup controls
- **Library** - recently played tracks, liked songs and Spotify playlists
- **Queue** - current and upcoming tracks
- **Detail** - album, artist, or playlist playback and Listen Later actions
- **Settings** - device, timer, account, reliability status, and diagnostics

The player layout, navigation and mini-player styles live in `app.css`. Saved reads local browser storage. Opening Library loads Spotify data on demand. Concurrent library loads share one request group.

Keep 44px-class tap targets, safe-area insets, visible keyboard focus, and reduced-motion support. Avoid hover-only actions. Use real buttons for result and device actions, retain accessible action names and current-navigation state, and keep the seek slider keyboard-operable. Modal dialogs trap focus, isolate the background, close with Escape, and restore focus to the opener. Global shortcuts must not hijack inputs, buttons, links, sliders, composing text, or modal interaction. Search responses belong to their request sequence so an older result cannot overwrite a newer search.

The document root owns vertical page scrolling. Keep horizontal clipping and overscroll suppression on `html`, not `body`: clipping on both elements makes the body an extra scroll container, and body overscroll suppression can trap wheel/touch scrolling before it reaches the document. Retain native scrolling inside lyrics, diagnostics, and modals; do not add wheel/touch interception.

## Troubleshooting

| Symptom | Meaning | Recovery |
|---|---|---|
| `401` after wake | Access token expired/revoked while suspended | Let recovery refresh; reauthorize only on `invalid_grant` |
| `404`, `NO_ACTIVE_DEVICE`, or device not found | A fresh SDK ID is still propagating, or the old device vanished | CleanPlay tries one bounded local registration window and one targeted start retry. If the final start still fails, choose Reload player, then tap Play on the fresh page; the selected playback and queue are kept. Play can also try a same-page replacement. For remote playback, choose a live device |
| Sign-in required after about six months | Fixed refresh-token lifetime reached | Complete PKCE authorization again |
| Play here is silent on iPhone | User gesture missing or SDK was genuinely retired | Tap a playback action once to activate the browser player |
| `sdk_activation` with reason `autoplay` at a track boundary | The SDK reports browser autoplay blocking; this does not prove the player was replaced or the token expired | Tap Play; if repeated on desktop, inspect the site's media-autoplay permission. Do not silently change global browser permissions or promise this fixes iOS suspension |
| Next song waits until iPhone unlock, but works in ordinary Safari | Observed standalone/background limitation, not necessarily auth/device loss | Use Safari; on iOS 26 add a browser shortcut with Open as Web App off. Export/import Listen Later before retiring the old icon |
| Shell opens but controls fail offline | Only static shell is cached | Reconnect |
| Old UI after deploy | Previous service-worker shell remains | Close/reopen or hard-refresh; verify cache version bump |
| Intermittent failure vanished | Evidence was lost during recovery | Copy redacted diagnostics before clearing/signing out |

## Deployment verification

1. Edit repository files and bump `CACHE_VERSION` for shell changes. Keep the versioned stylesheet and visuals script URLs identical in index.html and the worker allowlist.
2. Test through HTTP/HTTPS, not a `file:` URL.
3. Inspect the diff, commit, and push `main`.
4. Wait for a successful Pages build, then hard-refresh desktop.
5. Test desktop and narrow layouts for native scrolling, keyboard navigation, dialogs, overlapping searches, mini-player controls, Library loading, Saved export/import and shell updates. Verify old bookmarks open CleanPlay and pasted music links stay in the app.
6. Test actual iPhone Safari and installed standalone separately: launch, auth callback, Play here gesture, multiple locked-screen track transitions, pause after unlock, remote playback, offline shell, Listen Later persistence, and diagnostics copy/clear. Desktop mobile emulation does not verify iOS background audio.

Do not commit personal contact details, Client Secrets, tokens, or copied diagnostics to this public repository.

## Limitations and future directions

- iOS can suspend the PWA/SDK; a service worker or silent audio cannot guarantee background playback.
- Offline shell support is not offline music.
- Web Playback SDK and the Development Mode app owner require Premium under current rules.
- Third-party lyrics may be missing or inaccurate; opening Lyrics sends the current track metadata to LRCLIB.
- GitHub Pages project sites share the mvdnest.github.io origin. A dedicated custom domain would isolate CleanPlay's browser storage from other projects on that origin.
- Listen Later is local-only and can be lost with site data.
- Spotify/iOS may show artwork in system-owned media UI.

Wrapping CleanPlay in a native iOS app offers no guarantee against background suspension. [Spotify's native iOS App Remote SDK](https://developer.spotify.com/documentation/ios/getting-started) requires the Spotify app. Ordinary Safari remains the user-verified option for local playback without that app. A backend could add cross-device Listen Later, HttpOnly refresh-token storage or centralized opt-in diagnostics. It cannot stop iOS suspending browser audio. Avoid competing audio elements and rapid rebuild loops.

## History

1. **v1** - basic text-only remote control with implicit OAuth.
2. **v2** - PKCE, Web Playback SDK, responsive redesign, lyrics, queue, sleep timer, and quality-of-life controls.
3. **v3** - iPhone PWA shell, remote-first reliability, resilient wake/auth/device recovery, local Listen Later, redacted diagnostics, and 2026 Spotify API migration.
4. **v3.3** - preserved iPhone SDK sessions through screen lock, restored continuous queued playback, and added an ordered local queue recovery ledger.
5. **v3.4** - restored single-media-session iPhone playback, serialized deliberate starts, and added a same-device retry for transient fresh-player `404`s.
6. **v3.4.1** - stopped treating iPhone's transient paused-at-zero SDK states as ended tracks, serialized recovery, and reactivated the existing audio element on every deliberate playback tap after wake.
7. **v3.5** - replaced stale-ID retries with a user-activation, exact-device discovery, explicit-transfer, then-play handshake; retained the latest intent and stopped SDK error skip storms after the first failure.
8. **v3.5.1** - added a short transfer-settle barrier for Spotify's unordered Player API operations and clears the reconnect banner as soon as the pending selection succeeds.
9. **v3.5.2** - removed the eventually-consistent `/devices` gate after SDK readiness and directly retries the authoritative transfer on a fresh activated generation.
10. **v3.6.0** - adds direct Start Playback fallback for fresh iPhone SDK devices, an SDK-native resume check, synchronous gesture activation, single-flight playback guards, queued-track preservation, and non-disruptive service-worker activation.
11. **v3.6.1** - keeps a proven SDK device route after a track/audio `playback_error`; only `not_ready` or an explicit Player API 404 can invalidate the iPhone player, preventing healthy-player rebuild loops.
12. **v3.6.2** - preserves a proven SDK route across ordinary iPhone suspension so the first post-unlock tap reuses the registered player instead of replacing it with an unregistered device ID.
13. **v3.7.0** - removes duplicate legacy implementations and polling-driven skip commands, serializes playback writes, expires only the route lease on lock, retains silent playback intents, verifies SDK audibility, unifies SDK loading, and adds deterministic regression tests plus redacted diagnostics v2.
14. **v3.8.0** - treats long-suspended SDK registrations as unconfirmed, keeps local commands pinned to an explicit device, waits through bounded fresh-device registration, requires real SDK position progress before declaring audio audible, preserves recovery queues across longer locks, and records standalone/progress evidence in diagnostics.
15. **v3.8.1** - confines time-based player replacement to iOS, preserves desktop players after backgrounding, and shares exhausted registration results across Here/Retry/new-song clicks to prevent duplicate transfer loops. Retry can directly play the remembered selection after a transfer-only 404.
16. **v3.8.2** - restores native wheel scrolling in Edge by removing the body scroll-chain trap. Keeps iPhone safe-area spacing, touch controls, bottom navigation, and all playback JavaScript unchanged.
17. **v4.0** - separates and substantially revises the responsive UI, adds a cross-view mini-player and safe Listen Later file portability, defers optional Spotify-library requests, improves keyboard/modal/search behavior, documents the user-confirmed Safari shortcut direction, removes time-based/hidden-only SDK retirement, keeps pause free of activation/transfer, and discards stale recovery snapshots once real continued playback is confirmed. Physical iPhone background behavior remains a separate verification requirement.
18. **v4.0.6** - offers an explicit Reload player fallback after completed local start recovery still returns `404`, preserves the exact playback selection and queue/position in a validated one-shot per-tab handoff, and requires a fresh Play tap after reload. No automatic reload or startup autoplay is introduced; the cause of the observed same-page recovery failure remains unproven.
19. **v4.1.0** - adds paged browsing, album and list continuation and queue refresh fixes.
20. **v4.2.0** - refreshes the interface, adds a shared waveform icon and larger touch controls, and uses the same local font offline. The Latin variable subset comes from @fontsource-variable/manrope 6.0.1 under the SIL Open Font License in fonts/OFL.txt. The decorative ribbon and logo are inline vectors. No media artwork or external font requests are required.
21. **v4.3.0** - adds the dedicated text-only player entry, direct Library tab and in-app track link lookup.
22. **v4.4.0** - adds Artist mix, Album order and Spotify only for single-song starts, and preserves intentional queue additions while preparing a mix.
23. **v4.5.0** - removes the external player and startup switch. Every launch uses CleanPlay, with dedicated Library and Saved tabs.
