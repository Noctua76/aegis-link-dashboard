import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const testDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(testDir, "..");
const auditSource = fs.readFileSync(
  path.join(root, "src/pages/AdminAuditLogs.jsx"),
  "utf8"
);
const appCss = fs.readFileSync(path.join(root, "src/App.css"), "utf8");
const analyticsSource = fs.readFileSync(
  path.join(root, "src/pages/Analytics.jsx"),
  "utf8"
);
const analyticsCss = fs.readFileSync(
  path.join(root, "src/pages/Analytics.css"),
  "utf8"
);

test("Admin Audit Logs uses the shared responsive header without changing its copy", () => {
  assert.match(auditSource, /<PageHeader title="Admin Audit Logs" subtitle="View and monitor Dashboard and Preview access sessions\."/);
  const shared = fs.readFileSync(path.join(root, "src/components/PageHeader.jsx"), "utf8");
  const styles = fs.readFileSync(path.join(root, "src/components/PageHeader.css"), "utf8");
  assert.match(shared, /<h1 className="aegis-page-title">\{title\}<\/h1>/);
  assert.match(shared, /className="aegis-page-subtitle">\{subtitle\}/);
  assert.match(styles, /h1\.aegis-page-title\s*\{[^}]*margin:\s*0;[^}]*font-size:\s*32px;[^}]*line-height:\s*1\.2/s);
  assert.match(styles, /p\.aegis-page-subtitle\s*\{[^}]*margin:\s*8px auto 0;[^}]*line-height:\s*1\.5/s);
  assert.match(styles, /\.aegis-page-heading\s*\{[^}]*min-width:\s*0;[^}]*text-align:\s*center/s);
});

test("Site Analytics pairs operational values with explicit labels", () => {
  for (const [label, field] of [
    ["Guards", "assigned_guards"],
    ["Total incidents", "total_incidents"],
  ]) {
    assert.match(
      analyticsSource,
      new RegExp(
        `${label}:\\s*\\{number\\(item\\.${field}\\)\\}`
      )
    );
  }

  for (const label of [
    "Assigned Guards",
    "Guard Performance Score",
    "Shift Coverage Rate",
    "Total Incidents",
  ]) {
    assert.match(
      analyticsSource,
      new RegExp(`label="${label}"`)
    );
  }

  assert.match(
    analyticsSource,
    /<span>\{label\}<\/span>\s*<strong>\{number\(value, suffix\)\}<\/strong>/
  );

  assert.match(analyticsSource, /return "No Data"/);
  assert.doesNotMatch(analyticsSource, /Currently On Duty|Active Incidents|Current Operational Overview/);
  assert.match(analyticsSource,/\/analytics\/sites\?days=\$\{days\}/);
  assert.match(analyticsSource,/overviewState\?\.days === days/);
});

test("Site Analytics retains labelled cards and responsive layout", () => {
  assert.match(analyticsSource, /className="analytics-sites-list"/);
  assert.match(analyticsSource, /className="analytics-overview"/);
  assert.match(analyticsSource, /className="analytics-detail-grid"/);

  assert.match(analyticsSource, /<h2>\{site\.site_name\}<\/h2>/);
  assert.match(analyticsSource, /<SiteAnalyticsChart\b/);

  assert.match(analyticsCss, /\.analytics-sites-list\b/);
  assert.match(analyticsCss, /\.analytics-detail-grid\b/);

  assert.match(
    analyticsCss,
    /@media \(max-width: 900px\)[\s\S]*?\.analytics-overview\s*\{[^}]*grid-template-columns:/s
  );

  assert.match(analyticsSource, /\/analytics\/sites/);
  assert.doesNotMatch(analyticsSource, /\/analytics\/summary/);
});

test("site assessment is selected-site only, score evidence is not fabricated, and details use dialogs",()=>{
  const summary=fs.readFileSync(path.join(root,"src/components/SiteAssessmentSummary.jsx"),"utf8");
  const chart=fs.readFileSync(path.join(root,"src/components/SiteAnalyticsChart.jsx"),"utf8");
  assert.match(analyticsSource,/<SiteAssessmentSummary assessment=\{assessment\} siteName=\{site\.site_name\} days=\{days\}/);
  assert.match(summary,/assessment\?\.assessment_components/);
  assert.match(summary,/validScore\(score\)/);
  assert.match(summary,/Not Applicable/);
  assert.match(summary,/No Data/);
  assert.match(summary,/risk\?\.priorities/);
  assert.match(analyticsSource,/<dialog ref=\{dialog\}/);
  assert.match(analyticsSource,/showModal\(\)/);
  assert.match(analyticsSource,/analytics-balanced-grid" key=\{detailKey\}/);
  assert.match(analyticsCss,/\.analytics-balanced-grid\s*\{[^}]*align-items:\s*stretch/);
  assert.match(analyticsCss,/\.analytics-patrol-full-width\s*\{\s*grid-column:\s*1 \/ -1/);
  assert.match(analyticsSource,/Known final outcomes/);
  assert.match(analyticsSource,/Verified Completion Rate/);
  assert.match(chart,/SERIES\.map\(series => <th key=\{series\.key\}>\{series\.label\}<\/th>\)/);
});
