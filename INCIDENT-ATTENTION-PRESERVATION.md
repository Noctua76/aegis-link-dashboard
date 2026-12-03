# Persistent incident attention

The existing authenticated `/incidents/live` route returns the complete incident list for `req.auth.effective_company_id` via the incident's site ownership, without LIMIT, pagination, latest-per-site grouping or a resolved timeline cutoff. The global dashboard RBAC classifier requires `incidents.view` for this GET. Backend baseline reviewed: `94299f8ab750836cefcd2a793413c35a2ba7f5d0`; no Backend modification is necessary.

Counts use distinct incident IDs and exact `active` / `in_progress` statuses. `resolved` records do not contribute. The `/incidents/site-monitoring` cards are not used to count incidents. Only counts and freshness stay in React memory; incident rows are not persisted. The existing five-second monitoring interval triggers one coalesced, authenticated read-only count request; the tracker has no additional interval. Counts are global across selected pages and filters. Site monitoring and its lifecycle transitions remain intact.

Active gives the sidebar red priority; In Progress uses amber when there is no Active. Filter attention is independent for each status and survives selection. A verified zero clears attention; unknown data shows a neutral placeholder. Transient errors, malformed payloads and timeouts retain prior counts with an explicit stale indicator and accessible description. 401/403 clears counts. No localStorage count cache exists. Tenant/session/permission identity masks old state immediately; disposed requests cannot publish. Twelve-second deadline covers headers and JSON body, coalescing prevents overlaps. The existing route returns all history; payload size follows that existing contract, with no new infrastructure or Backend query changes.

Reduced-motion users receive static colors/badges. Selected filter state and keyboard access remain explicit. No audio, desktop notification, dispatch, Questionnaire UI/engine, report/PDF, Settings, Patrol or incident lifecycle change.

Synthetic full-App Chromium verification exercises the actual App import and authenticated polling with all external requests blocked/mocked. The test clock manually advances the existing five-second callbacks. Tenant/permission changes rehearse the application's existing reload boundary; unit tests additionally verify a late disposed response cannot publish. No real API/provider traffic.

STOP AT INDEPENDENT MERGE ACCEPTANCE. No merge or deployment.

## Additional label correction
The incident field is now presented as **Additional Guard Information**, with placeholder “Additional information obtained during communication with the guard.” The response-section guidance and generated incident report use the same terminology. The existing investigation `guard_notes` payload/property, storage, permissions and resolution flow are unchanged. Settings' separate guard-profile notes field is not this incident field and remains unchanged.

On mobile, an open-incident navigation item stays pinned inside the existing horizontal menu. Selected-item centering reserves its width, keeping both the attention item and the selected destination visible.
