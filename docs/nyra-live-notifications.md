# NYRA — authenticated Shift Report live notifications

NYRA follows the final approved notification-window mockup. Its closed UI is one circular owl button at the bottom right, without text, banner, badge, toast or automatic opening. Clicking it opens the modeless window immediately above it; × or Escape closes it and restores launcher focus. Existing Dashboard layout, navigation, forms and operational behavior remain unchanged.

The original `luxury-ai-security-logo-for-aegis-link-combining-a.webp` is copied byte-for-byte to `src/assets/nyra-owl.webp` (33,288 bytes, SHA-256 `deff2ffa0d55b85f557d94f1ef83262cf77df6c8de2f59fe5e607b0fe7543106`). Both displayed images use this exact asset, with centered `object-fit: cover` and a circular CSS mask. No image modification or substitute artwork is used.

## Data, access and viewer

- One existing authenticated `GET /shift-reports/video/live` poll runs every five seconds across the authenticated application. The Shift Reports live section consumes the same feed; it does not add another poll. Overlapping requests are skipped; a ten-second request deadline marks unavailable telemetry explicitly and permits retry.
- Polling requires the server-hydrated current context, standard access, `shift_reports.view` and `shift_reports.live_view`. Read-only/Preview contexts are excluded. The Backend still owns actual tenant authorization and issues the existing short viewer leases. No new permission, API, database table or infrastructure is introduced.
- A notification is created only for Backend-confirmed `RECORDING` + `CONNECTED` live captures. It contains the authorized site, guard and authoritative recording/source start time; missing times stay Unknown. The notification appears for each independently authenticated eligible browser session regardless of its selected Dashboard page.
- Capture ID identifies a transmission. Polling, interruption and reconnects with a new transport room update the same card. Explicit stopped status can display an ended card/report reference. Missing rows or failed telemetry never fabricate completion; live certainty and the action are removed until verification recovers.
- `Προβολή τώρα` opens the unchanged existing `LiveViewer` on the same page. Its access, renewal, revocation, media cleanup and focus behavior are retained. The transport is connected only after this explicit click.
- Notifications and deduplication are bounded memory-only state: at most 40 cards and 512 recent capture IDs per current authorization scope. No names, video, tokens or notification history are added to browser storage. Scope/session/tenant/permission changes clear prior cards and media, and discard late responses. A page reload starts a fresh observation session with sound off.
- The modeless widget and existing viewer are rendered through a React portal outside `#root`. This avoids the accepted mobile shell's generic `#root > div` rules and prevents an invisible closed bar intercepting page clicks. All new visual selectors are scoped to NYRA. NYRA is excluded from print output; report/PDF layouts are not modified.

## Sound

Sound is a separate, local NYRA opt-in button inside the open window. It defaults off for each authorization scope, needs a direct user action, and reports enabled only while the browser AudioContext is running. Each newly confirmed capture produces one 200 ms, low-volume 660 Hz sine tone. Existing cards do not sound when the user enables sound later. No tone is replayed for repeat polling, navigation or the same capture's reconnect. Turning it off or changing authorization stops it. Browser/OS audio restrictions remain authoritative; an unavailable audio context is not falsely marked enabled.

No desktop notification, microphone, recording, paid integration, provider dispatch or OpenAI request is added by NYRA. A closed NYRA remains closed when a new live notification arrives.

## Verification

`npm test` includes focused scope, telemetry, bounded-memory, reconnect, source-time, audio lifecycle and original-asset tests. `security-tests/nyra.browser.mjs` runs the full application with two separate authorized browser contexts on Dashboard/Sites, plus foreign-tenant, denied and Preview contexts. It checks native Chromium WebAudio starts, synthetic video frames through the existing viewer/access/lease path, the exact capture ID, navigation, shared polling, stale telemetry, late responses, keyboard/focus, print exclusion and 320–1920 px layouts. Backend and SFU responses in that focused UI test are synthetic; it contacts no production tenant or external provider. The existing actual WebRTC acceptance remains separate from this UI-boundary test.

## ALD live acceptance after approved deployment

This PR does not merge or deploy. The live ALD test remains pending release approval and an actual Guard-started transmission. Use two authorized standard Dashboard users in the Demo company, one on Dashboard and one on Sites (or other pages). Open NYRA once to enable each user's sound, then close it. The Guard starts video in an authorized ALD Shift Report. Both users must receive the card while their windows remain closed, hear one tone, and open the correct transmission through `Προβολή τώρα`. Interrupt/reconnect the same capture and confirm one card and no second tone. Close each window and verify that only the owl remains. Do not trigger Panic, SMS, voice, push or other test alerts. Record the observed results; synthetic Chromium results are not a claim that this production ALD acceptance has occurred.
