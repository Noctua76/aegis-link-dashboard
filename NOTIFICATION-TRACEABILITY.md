# Stage 1.1 Notification Details provenance

Only the existing Notification Details modal adds six Last changed / Changed by blocks. The compact card, dynamic telemetry, rules, AI, permissions and all credential workflows are unchanged. Source: additive authenticated Backend `notification_history`; missing/unsupported/stale or value-mismatched metadata becomes Unknown. Actor labels identify only a pinned deployment-automation mechanism. Human status publishers are recorded separately and do not establish Changed by. Times are displayed in Europe/Athens.

`src/config/notification-parameters.json` is a versioned source snapshot for the three Dashboard capabilities, not an activation switch. Pair with the Backend traceability PR and its architecture/history matrix. No database or provider action is added. No merge/deployment before independent acceptance.

## Targeted durability correction

The six accepted modal fields are unchanged. A discrete verification sentence now separates current checkpoint retrieval (`current`, `pending`, `unavailable`) from the last confirmed parameter change. Unavailable/pending verification never suppresses a validated historical entry. The existing read-only Backend contract provides that evidence; missing/mismatched facts remain Unknown. Release metadata capture uses a separate `meta/notification-history` Git ref and `release/notification-checkpoint.cjs`, with a successful main Pages `workflow_run` trigger and six-hour full reconciliation, avoiding GITHUB_TOKEN recursive-event suppression. The metadata workflow checks out trusted main, writes only public receipts, and does not deploy. The Backend durability addendum defines shared retention, replay, restart/bundle behavior and limitations. No new UI editing or telemetry semantics.
