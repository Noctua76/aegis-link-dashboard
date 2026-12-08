import { useState } from "react";

const SERIES = [
  { key: "panic_incidents", label: "Recorded incidents", color: "#a78bfa" },
  {
    key: "critical",
    label: "Critical",
    color: "#ef4444",
  },
  {
    key: "attention",
    label: "Attention",
    color: "#f59e0b",
  },
  {
    key: "duty_sessions",
    label: "Duty Sessions",
    color: "#22c55e",
  },
];

function metricValue(point, key) {
  if (
    !point ||
    (point.data_status === "unavailable" && key !== "panic_incidents") ||
    point[key] === null ||
    point[key] === undefined ||
    point[key] === ""
  ) {
    return null;
  }

  const value = Number(point[key]);

  return Number.isFinite(value) && value >= 0
    ? value
    : null;
}

export default function SiteAnalyticsChart({ data }) {
  const [visible, setVisible] = useState("all");

  const points = Array.isArray(data?.points)
    ? data.points
    : [];

  if (!points.length) {
    return (
      <p className="analytics-note">
        No recorded historical data available.
      </p>
    );
  }

  const activeSeries = SERIES.filter(
    (series) =>
      visible === "all" || series.key === visible
  );

  const values = points.flatMap((point) =>
    activeSeries
      .map((series) => metricValue(point, series.key))
      .filter((value) => value !== null)
  );

  const maximum = Math.max(
    4,
    Math.ceil(Math.max(0, ...values) / 4) * 4
  );

  const width = 800;
  const height = 280;
  const left = 48;
  const right = 24;
  const top = 20;
  const bottom = 42;

  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;

  const x = (index) =>
    points.length === 1
      ? left + plotWidth / 2
      : left +
        (index / (points.length - 1)) * plotWidth;

  const y = (value) =>
    top + plotHeight -
    (value / maximum) * plotHeight;

  const ticks = [0, 1, 2, 3, 4].map(
    (step) => (maximum / 4) * step
  );

  const labelInterval = Math.max(
    1,
    Math.ceil(points.length / 6)
  );

  function buildSegments(key) {
    const segments = [];
    let segment = [];

    points.forEach((point, index) => {
      const value = metricValue(point, key);

      if (value === null) {
        if (segment.length) segments.push(segment);
        segment = [];
        return;
      }

      segment.push(`${x(index)},${y(value)}`);
    });

    if (segment.length) segments.push(segment);

    return segments;
  }

  return (
    <div className="analytics-chart">

      <div className="analytics-chart-controls">

        <label>
          Display

          <select
            value={visible}
            onChange={(event) =>
              setVisible(event.target.value)
            }
          >
            <option value="all">
              All metrics
            </option>

            {SERIES.map((series) => (
              <option
                key={series.key}
                value={series.key}
              >
                {series.label}
              </option>
            ))}
          </select>

        </label>

        <div className="analytics-chart-legend">

          {activeSeries.map((series) => (
            <span key={series.key}>
              <i
                style={{
                  backgroundColor: series.color,
                }}
              />
              {series.label}
            </span>
          ))}

        </div>

      </div>

      {values.length === 0 ? (
        <p className="analytics-note">
          No verified observations for this period.
        </p>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="analytics-chart-svg"
          role="img"
          aria-label="Recorded operational assessments by date"
        >

          {ticks.map((tick) => (
            <g key={tick}>

              <line
                x1={left}
                y1={y(tick)}
                x2={width - right}
                y2={y(tick)}
                stroke="#374151"
                strokeDasharray="4 4"
              />

              <text
                x={left - 10}
                y={y(tick) + 4}
                textAnchor="end"
                fill="#9ca3af"
                fontSize="12"
              >
                {tick}
              </text>

            </g>
          ))}

          {activeSeries.map((series) => (
            <g key={series.key}>

              {buildSegments(series.key).map(
                (segment, index) => (
                  <polyline
                    key={index}
                    points={segment.join(" ")}
                    fill="none"
                    stroke={series.color}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )
              )}

              {points.map((point, index) => {
                const value = metricValue(
                  point,
                  series.key
                );

                if (value === null) return null;

                return (
                  <circle
                    key={index}
                    cx={x(index)}
                    cy={y(value)}
                    r={points.length > 30 ? 2.5 : 4}
                    fill={series.color}
                  >
                    <title>
                      {point.date}: {series.label} — {value}
                    </title>
                  </circle>
                );
              })}

            </g>
          ))}

          {points.map((point, index) => {
            if (
              index % labelInterval !== 0 &&
              index !== points.length - 1
            ) {
              return null;
            }

            if (
              index !== points.length - 1 &&
              points.length - 1 - index < labelInterval
            ) {
              return null;
            }

            return (
              <text
                key={index}
                x={x(index)}
                y={height - 14}
                textAnchor="middle"
                fill="#9ca3af"
                fontSize="11"
              >
                {String(point.date).slice(5)}
              </text>
            );
          })}

        </svg>
      )}

      <p className="analytics-note">
        Recorded incidents are counted by date. Critical, Attention and Duty Sessions count operational assessment records, not separate incidents. Zero means no records counted; No Data means history is unavailable. The current day may be incomplete.
      </p>

      <details className="analytics-chart-data">

        <summary>View chart data</summary>

        <div className="analytics-chart-table-wrap">

          <table>

            <thead>
              <tr>
                <th>Date</th>
                {SERIES.map(series => <th key={series.key}>{series.label}</th>)}
                <th>Data Status</th>
              </tr>
            </thead>

            <tbody>

              {points.map((point, index) => (
                <tr key={`${point.date}-${index}`}>

                  <td>{point.date}</td>

                  {SERIES.map((series) => (
                    <td key={series.key}>
                      {metricValue(point, series.key)
                        ?? "No Data"}
                    </td>
                  ))}

                  <td>
                    {point.data_status === "partial_day"
                      ? "Partial day"
                      : point.data_status === "recorded_history"
                        ? "Recorded"
                        : "Unknown"}
                  </td>

                </tr>
              ))}

            </tbody>

          </table>

        </div>
        {points.some(point => Object.keys(point.attention_breakdown || {}).length > 0) && (
          <details className="analytics-chart-data">
            <summary>Attention record breakdown</summary>
            {points.filter(point => Object.keys(point.attention_breakdown || {}).length > 0).map(point => (
              <div key={point.date} className="analytics-attention-day">
                <strong>{point.date}</strong>
                {Object.entries(point.attention_breakdown).map(([reason, count]) => (
                  <div key={reason} className="analytics-detail-row">
                    <span>{({PATROL_OVERDUE: "Patrol overdue", PATROL_MISSED: "Patrol missed"})[reason] || reason.replaceAll("_", " ")}</span>
                    <strong>{count}</strong>
                  </div>
                ))}
              </div>
            ))}
          </details>
        )}
      </details>

    </div>
  );
} 
