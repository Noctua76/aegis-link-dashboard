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

test("Admin Audit Logs uses page-scoped mobile title spacing without changing its copy", () => {
  assert.match(auditSource, /<h1 className="admin-audit-title">\s*Admin Audit Logs\s*<\/h1>/);
  assert.match(auditSource, /<p className="admin-audit-subtitle">/);
  const auditStyles = appCss.slice(appCss.indexOf(".admin-audit-page"));
  const desktopTitleRule = auditStyles.match(/\.admin-audit-title\s*\{([^}]*)\}/)?.[1] || "";
  const mobileTitleRule = auditStyles.match(
    /@media \(max-width: 768px\)[\s\S]*?\.admin-audit-title\s*\{([^}]*)\}/
  )?.[1] || "";

  assert.match(desktopTitleRule, /font-size:\s*42px/);
  assert.match(desktopTitleRule, /margin-bottom:\s*8px/);
  assert.doesNotMatch(desktopTitleRule, /margin:\s*0 0 8px/);
  assert.match(mobileTitleRule, /font-size:\s*34px/);
  assert.match(mobileTitleRule, /line-height:\s*1\.12/);
  assert.match(mobileTitleRule, /margin:\s*0 0 12px/);
  assert.match(
    appCss,
    /@media \(max-width: 768px\)[\s\S]*?\.admin-audit-subtitle\s*\{[^}]*line-height:\s*1\.5/s
  );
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
