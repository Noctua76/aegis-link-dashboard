# NYRA — live notifications and Shift Report refresh

Production baseline: Dashboard PR #43, merge `cfa462d3f8a095778f00df26e32797b1c4bae0ac`, v2.0.0 build 580. This follow-up changes Dashboard behavior only. No Backend, Guard, schema, permission, delivery or LiveKit changes are required.

## Notification lifecycle

- The existing shared authenticated `GET /shift-reports/video/live` continues every five seconds across Dashboard pages. Opening Shift Reports consumes that same live feed, without another video poll. Only server-confirmed `RECORDING` + `CONNECTED` captures create new-live notifications.
- A new capture opens the existing NYRA window above the owl on every authorized user's current page, regardless of mute. It shows the authorized site, guard, authoritative start time and `Προβολή τώρα`. The viewer connects only after that explicit click, through the unchanged existing access/lease endpoints.
- Capture ID is the notification identity. Polls, navigation, interruption and reconnection update one card. Closing with ×/Escape or the owl is respected for that capture. The next newly confirmed capture opens the window again. Automatic opening does not steal keyboard focus from another form or dialog; manual keyboard opening retains the existing focus behavior.
- A server-confirmed `STOPPED` capture shows `Η μετάδοση έληξε`. Until an authoritative report ID is returned it says `Αναφορά υπό σύνταξη`. Once bound, `Άνοιγμα αναφοράς` selects Shift Reports and loads that exact ID through the existing authenticated detail endpoint. Existing read/acknowledgement permissions and workflows apply. Current list filters do not block access to the authorized exact detail.
- A previously verified terminal state/report link remains available when the capture leaves the live feed. Missing or failed telemetry for a non-terminal capture remains explicitly unknown; it never invents completion or report association.
- The current Backend live feed returns at most 50 captures started within five minutes. This follow-up does not extend that contract or infer a report ID from a guard/site/time match. A binding first made after a capture leaves that feed cannot be discovered by NYRA using this contract; the report itself still appears in the automatically refreshed authorized report list. Notification state remains bounded, memory-only: 40 cards and 512 recent IDs per authorization scope. Reload starts a new observation session; this is not durable notification history.

## Sound and browser restrictions

Sound is wanted by default. Only an explicit user mute/unmute saves `muted`/`enabled` under `aegis-nyra-sound:v1:<user-id>` in this browser. The key contains no token, company name, recording or operational content. A different user gets their own preference; scope cleanup never silently persists mute. Other tabs can observe preference changes through the storage event.

The local 200 ms, low-volume 660 Hz tone uses native WebAudio. NYRA distinguishes the user's sound preference from a running audio context. No browser autoplay restriction is bypassed. The first permitted pointer/keyboard gesture unlocks audio. Pending new-live IDs are deduplicated and bounded to 40; each can sound once on unlock. Muting clears pending tones. Existing or muted captures never replay when sound is enabled later. Visual opening is independent of audio readiness. The sound button's title identifies a pending audio-unlock state.

## Report freshness and request boundaries

- The existing `/shift-reports/unread-count` refresh changes from 30 seconds to four seconds on active tabs. The existing bounded `/shift-reports` list refreshes independently every four seconds only while that page is mounted. A normal foreground request therefore has approximately one second of network/rendering budget within the five-second target. This is a target, not a guarantee under outages, server delays or browser background throttling.
- An unchanged unread count is never used to suppress list refresh. Reports with pending video and reports without video are both ordinary report-list entries. The existing server limit of 500 filtered reports remains unchanged.
- Background refresh preserves mounted rows, active filters, page scroll, the selected report, detail scroll and loaded media. It does not show a loading replacement over a successful snapshot. Filter changes perform an explicit load. Filtered summary counts no longer overwrite the global sidebar unread count.
- Polling is single-flight, has a ten-second deadline, pauses in hidden tabs and refreshes on foreground/focus/network recovery. Temporary failure retains the previous successful snapshot with an error; 401/403 clears private list/detail state and stops that poll.
- Requests use the captured authenticated session and `no-store`. Session, user, tenant, permission and filter changes discard obsolete responses. Cleanup aborts requests; timed-out responses cannot publish later. Exact report navigation always reauthorizes; a denied detail cannot fall back to a cached list row or notification contents.

## Visual and functional preservation

The approved NYRA stylesheet, original owl bytes, circular CSS masks, body portal, page layout, report stylesheet and print/PDF layouts are unchanged. Closed NYRA contains only the round owl button. The original owl remains 33,288 bytes with SHA-256 `deff2ffa0d55b85f557d94f1ef83262cf77df6c8de2f59fe5e607b0fe7543106`.

The existing LiveViewer, stored video playback, photographs, acknowledgement, report exports, tenant RBAC, Preview restrictions and notification providers retain their existing server-side contracts. No alert or provider call is made by this work.

## Verification and release gate

`npm test` covers audio default/mute persistence, blocked-audio recovery, single-flight deadlines, stale scope disposal, authorization errors and unchanged-unread refresh. The full-App `security-tests/nyra.browser.mjs` uses isolated synthetic tenants, users and SFU responses with real Chromium audio/video primitives. It checks automatic opening with sound/mute, reconnection dismissal, new-capture reopening, the exact existing viewer/report paths, pending video, unaccelerated foreground freshness, filters/scroll/detail preservation, unknown telemetry, authorization denial, original layout and 320–1920 px viewports. No production data or external provider is used.

The real two-user ALD trial is pending separately approved deployment. Use one sound-enabled and one muted standard user on different pages, start a Guard-authorized live, check both auto-open, one tone/zero tones and the exact viewer. Close/reconnect the same capture (no reopen/tone), then start another capture (both reopen). With Shift Reports already open, submit one report with video and one without; verify both appear without reload, then open the bound report from the ended NYRA card. Do not trigger Panic, SMS, voice, push or email tests.

Stop at independent acceptance: no merge or deployment in this PR.
