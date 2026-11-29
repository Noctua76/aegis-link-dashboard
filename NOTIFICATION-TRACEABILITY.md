# Stage 1.1 Notification Details provenance

Only the existing Notification Details modal adds six Last changed / Changed by blocks. The compact card, dynamic telemetry, rules, AI, permissions and all credential workflows are unchanged. Source: additive authenticated Backend `notification_history`; missing/unsupported/stale or value-mismatched metadata becomes Unknown. Actor labels identify only a pinned deployment-automation mechanism. Human status publishers are recorded separately and do not establish Changed by. Times are displayed in Europe/Athens.

`src/config/notification-parameters.json` is a versioned source snapshot for the three Dashboard capabilities, not an activation switch. Pair with the Backend traceability PR and its architecture/history matrix. No database or provider action is added. No merge/deployment before independent acceptance.
