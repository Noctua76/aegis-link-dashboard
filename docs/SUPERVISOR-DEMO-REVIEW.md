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

Open `http://127.0.0.1:5173/#supervisor/now`. An approved separate preview URL connected to the real Demo tenant has not been confirmed. Selecting Demo in the production Dashboard opens build 599. The browser acceptance suite supplies its own isolated synthetic API responses. Its screenshots contain synthetic records.

## Data sources

| Tab | Existing Dashboard source and interpretation |
| --- | --- |
| Τώρα | `/incidents/workspace` for the first page of open incidents and its tenant totals. Event Logs uses `/guards/shifts/history` for the effective tenant's planned windows and backend `no_guard` status. The attention list shows a pending start when that current shift has no check-in evidence. `/patrols/sites` supplies due-soon and overdue occurrences inside the site's observed shift window. Planned future patrols and terminal missed occurrences retain their existing meaning. |
| Συμβάντα | `/incidents/workspace` supplies the paginated open queue and focused incident detail in one snapshot. `/incidents/history` supplies resolved rows on the tenant's current day and any preceding day on which a continuing shift started. Resolutions are matched to the site's recorded shift window. Up to 50 records per date are read, with a follow-up link to the full Dashboard when history is partial. A focused closed record uses the history API's existing resolution details. |
| Ομάδα | `/guards/shifts/history` supplies recorded shift assignments and check-ins, and `/guards/active` supplies On Duty using the Dashboard's existing rule. `/guards` supplies the permitted phone number by guard ID. The client stores only the fields needed for dialing and uses a user-activated `tel:` link. |
| Φυλάξεις | `/sites` supplies active tenant sites. Details join current shifts, patrols and confirmed duty by site ID. The common workspace supplies complete site totals keyed by server-provided site ID, including when a site's records span multiple pages. Site detail requests use the same site ID. |

## Translation of the mockup to the existing contracts

- The preview omits the mockup-only scenario switcher and simulated phone status bar. The automated test reproduces active, quiet, empty, and stale states.
- **Επιβεβαιωμένη κάλυψη** shows **Μη διαθέσιμο** for required positions. Site assignment totals and active sessions are different measures. The existing read contracts provide no current required-post denominator paired with confirmed occupied positions. The coverage card and Site views show the count of distinct guards confirmed on duty, separately from required positions. The shift warning represents absent confirmation for a recorded window.
- The full Live Incidents queue uses the existing GET `/incidents/site-monitoring?workspace=open` contract. The companion Backend draft serves it through the same read-only handler as Supervisor's dedicated `GET /incidents/workspace`. Earlier backends lack the dedicated route. Supervisor reports that source as unavailable and avoids the former write-on-read endpoint.
- The shared incident payload provides the recorded guard and lifecycle timestamps, with resolution details where available. It has no guard ID, current operator, or full event timeline. The incident detail displays available trigger and resolution timestamps and the recorded resolver when furnished. The incident's latest check-in and call target require a stable guard association. Calling is available on eligible Team and Site entries with that association. Full Live Incidents remains the place for investigation actions.
- The access gate checks the authenticated effective Demo context and existing operational permissions. The backend enforces each existing scoped endpoint. A temporary Preview account is excluded. System Owner users can enter the Demo's existing tenant context without administrative elevation. Operational requests are GET only. Existing Dashboard authentication and heartbeat behavior still apply.

## Same incident before and after the automatic transition

The existing Guard Operational Monitor in the companion Backend draft advances due, still-active incidents once from the stored deadline. Both UIs read the persisted status from the same paginated query. Each response returns its list, tenant counts, site counts and focused detail from a consistent database snapshot. The Supervisor presents the new state on its first successful read after the worker commits.

| Timing | Full Live Incidents | Supervisor |
| --- | --- | --- |
| Before the deadline or before a successful monitor cycle | Active | **Ενεργό** |
| First successful read after the monitor commits | In Progress | **Σε εξέλιξη** in Τώρα, Συμβάντα and focused detail |

The existing monitor interval is 60 seconds. The Dashboard's existing polling cadences are 5 seconds for Live Incidents and 20 seconds for Supervisor. Reads returning before the commit may show the earlier state. The browser test models the independent scheduler with synthetic fixtures. The companion Backend draft verifies the actual timed transition and lock behavior in PostgreSQL.

## Acceptance boundaries

The automated Chromium review exercises the real App at 320 and 390 px with incident deep links, reload, browser Back, touch and keyboard. It checks the default Dashboard at 320 and 1440 px, confirmed empty results, authorization denial and invalidation of held responses on a session or tenant change. The delay warning appears in the persistent header area before scrollable data. It lists each stale source with its own last successful read time, stays visible at both widths and disappears after recovery. The browser checks the link target in Team and Sites and intercepts the call action.

Pending before release are comparison against actual Demo operational data, physical Android Chrome and iPhone Safari checks, and opening the OS dialer without placing the call. A live authorized preview on an allowed origin is needed for those checks.
