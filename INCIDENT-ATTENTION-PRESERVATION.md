# Persistent incident attention

The existing authenticated `/incidents/site-monitoring` response is extended by the companion Backend PR with `open_incident_counts: { active, in_progress }`. One tenant-scoped SQL aggregate counts all open incidents, including multiple incidents at one Site. Backend baseline: `94299f8ab750836cefcd2a793413c35a2ba7f5d0`. Existing requireAuth and incidents.view checks are preserved.

The Dashboard consumes that aggregate together with the existing cards in exactly one request per existing five-second monitoring tick. The tracker adds no interval and never fetches `/incidents/live` historical records. Only counts, freshness and confirmation time remain in component state. Cards never serve as incident counts. Count normalization requires two safe non-negative integers.

Active gives the sidebar red priority; In Progress uses amber when there is no Active. Filter attention is independent for each status and survives selection. A verified zero clears attention; unknown data shows a neutral placeholder. Transient errors, malformed payloads and timeouts retain prior counts with an explicit stale indicator and accessible description. 401/403 clears counts. No localStorage count cache exists. Tenant/session/permission identity masks old state immediately; disposed requests cannot publish. Twelve-second deadline covers headers and JSON body, coalescing prevents overlaps. Missing/null/malformed aggregate data (including old Backend responses) preserves existing card display but leaves counts unknown/stale; there is no historical-record fallback.

Reduced-motion users receive static colors/badges. Selected filter state and keyboard access remain explicit. No audio, desktop notification, dispatch, Questionnaire UI/engine, report/PDF, Settings, Patrol or incident lifecycle change.

Synthetic full-App Chromium verification exercises the actual App import and authenticated polling with all external requests blocked/mocked. The test clock manually advances the existing five-second callbacks. Tenant/permission changes rehearse the application's existing reload boundary; unit tests additionally verify a late disposed response cannot publish. No real API/provider traffic.

STOP AT INDEPENDENT MERGE ACCEPTANCE. No merge or deployment.

## Additional label correction
The incident field is now presented as **Additional Guard Information**, with placeholder “Additional information obtained during communication with the guard.” The response-section guidance and generated incident report use the same terminology. The existing investigation `guard_notes` payload/property, storage, permissions and resolution flow are unchanged. Settings' separate guard-profile notes field is not this incident field and remains unchanged.

On mobile, an open-incident navigation item stays pinned inside the existing horizontal menu. Selected-item centering reserves its width, keeping both the attention item and the selected destination visible.

## Coordinated additive release
Deploy the companion Backend aggregate before Dashboard PR #29. Legacy Dashboard consumers remain compatible with the additive response. The accepted UI, styles, badges, motion and Additional Guard Information terminology are unchanged by this optimization.
