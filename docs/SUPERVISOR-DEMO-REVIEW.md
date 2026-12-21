# Aegis Link Supervisor Demo review

The production starting point is Dashboard v2.1.0 build 599. The Pages deploy at [run 50534906391](https://github.com/Noctua76/aegis-link-dashboard/actions/runs/50534906391) and the main branch both identify commit `ea188dd6bc4764a37fa0ca7e10710c50aa8e58a6` from PR #64.

## Preview access

The draft PR workflow builds the exact head into the `supervisor-demo-review` artifact. The full Dashboard is still the default entry point. Production builds omit the preview unless explicitly built with `VITE_SUPERVISOR_DEMO_PREVIEW=true`.

To review real Demo data, serve the artifact on an existing, approved review origin for the configured backend. Sign in through the standard Dashboard with an eligible Demo account, or enter the Demo company from the System Owner workspace. Select **Προβολή Επόπτη** or open the same Dashboard URL with `#supervisor/now`. The tabs, site details and incident details use fragment routes that survive a refresh on GitHub Pages. **Πλήρες Dashboard** returns to the full application. Temporary Preview accounts and users without the required operational read permissions see the access message on a direct link.

The production backend currently allows browser requests from the production Dashboard and Guard origins. The workflow uploads an artifact and keeps the production Pages site untouched. The artifact and localhost need an already approved Demo review origin/backend pair to load live data. The optional GitHub variable `AEGIS_SUPERVISOR_DEMO_API_BASE_URL` supplies the URL of that backend when available. The project already supports a local development backend at `http://localhost:5000`. With a Demo tenant there, launch the Dashboard with:

```bash
npm ci
VITE_SUPERVISOR_DEMO_PREVIEW=true npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173/#supervisor/now`. The browser acceptance suite supplies its own isolated synthetic API responses. Its screenshots contain synthetic records.

## Data sources

| Tab | Existing Dashboard source and interpretation |
| --- | --- |
| Τώρα | `/incidents/live` for current active and in-progress records. Event Logs uses `/guards/shifts/history` for the effective tenant's planned windows and backend `no_guard` status. The attention list shows a pending start when that current shift has no check-in evidence. `/patrols/sites` supplies due-soon and overdue occurrences inside the site's observed shift window. Planned future patrols and terminal missed occurrences retain their existing meaning. |
| Συμβάντα | `/incidents/live` supplies the open queue. `/incidents/history` supplies resolved rows on the tenant's current day and any preceding day on which a continuing shift started. Resolutions are matched to the site's recorded shift window. Up to 50 records per date are read, with a follow-up link to the full Dashboard when history is partial. A focused closed record uses the history API's existing resolution details. |
| Ομάδα | `/guards/shifts/history` supplies recorded shift assignments and check-ins, and `/guards/active` supplies On Duty using the Dashboard's existing rule. `/guards` supplies the permitted phone number by guard ID. The client stores only the fields needed for dialing and uses a user-activated `tel:` link. |
| Φυλάξεις | `/sites` supplies active tenant sites. Details join current shifts, patrols and confirmed duty by site ID. The legacy open feed omits site IDs, so site-level incident counts require a unique exact site name. Counts with an ambiguous or missing site match display **Μη διαθέσιμο**. |

## Translation of the mockup to the existing contracts

- The preview omits the mockup-only scenario switcher and simulated phone status bar. The automated test reproduces active, quiet, empty, and stale states.
- **Επιβεβαιωμένη κάλυψη** shows **Μη διαθέσιμο** for required positions. Site assignment totals and active sessions are different measures. The existing read contracts provide no current required-post denominator paired with confirmed occupied positions. Active duty sessions are displayed separately. The shift warning represents absent confirmation for a recorded window.
- The full Live Incidents queue uses GET `/incidents/site-monitoring`, whose existing handler can advance active incidents through automatic reset. Supervisor uses the existing GET `/incidents/live` read instead. That legacy list is unpaginated and exposes persisted state, so automatic-reset timing and site attribution can differ from Live Incidents. Supervisor does not initiate a lifecycle transition.
- The legacy incident record has no guard ID, current operator, or full event timeline. The incident detail displays available trigger and resolution timestamps and the recorded resolver when furnished. The incident's latest check-in and call target require a stable guard association. Calling is available on eligible Team and Site entries with that association. Full Live Incidents remains the place for investigation actions.
- The access gate checks the authenticated effective Demo context and existing operational permissions. The backend enforces each existing scoped endpoint. A temporary Preview account is excluded. System Owner users can enter the Demo's existing tenant context without administrative elevation. Operational requests are GET only. Existing Dashboard authentication and heartbeat behavior still apply.

## Acceptance boundaries

The automated Chromium review exercises the real App, direct routes, refresh, browser Back, touch and keyboard at 320 and 390 px, default Dashboard at 320 and 1440 px, stale data, confirmed empty results, authorization denial, and invalidating held responses on a session change. It checks the destination of the dial link with the call action intercepted. Real Android Chrome, iPhone Safari, OS dialer behavior, and comparison against actual Demo operational data require a live authorized preview on an allowed origin.
