import test from "node:test";
import assert from "node:assert/strict";
import { hasGuardOnDuty, countGuardsOnDuty, guardLoginTime } from "../src/utils/guardDuty.js";

test("guard counter and cards share a non-empty-name predicate; site placeholders never count", () => {
  const rows = [null, {}, { full_name: "" }, { full_name: "   " }, { full_name: 0 }, { full_name: "Demo Guard", site_id: 1 }, { full_name: "Second Guard", site_id: 1 }];
  assert.equal(countGuardsOnDuty(rows), 2);
  assert.equal(hasGuardOnDuty(null), false);
  assert.equal(hasGuardOnDuty({ full_name: " Demo " }), true);
  assert.equal(countGuardsOnDuty([]), 0);
});

test("logged-in time preserves valid existing browser-local formatting without inventing timestamps", () => {
  const timestamp = "2026-12-05T19:30:00";
  assert.equal(guardLoginTime(timestamp), new Date(timestamp).toLocaleTimeString());
  for (const value of [undefined, null, "", "bad date"]) assert.equal(guardLoginTime(value), "Unknown");
});
