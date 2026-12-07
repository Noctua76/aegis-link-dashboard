import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../config/api";

export default function SiteAnalyticsReportActions({
  token,
  siteId,
  days,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const controllerRef = useRef(null);
  const generation = useRef(0);
  const urls = useRef(new Set());
  const windows = useRef(new Set());
  const timers = useRef(new Set());

  useEffect(() => {
    return () => {
      generation.current++;
      controllerRef.current?.abort();
      controllerRef.current = null;

      timers.current.forEach(clearTimeout);
      urls.current.forEach((url) =>
        URL.revokeObjectURL(url)
      );

      windows.current.forEach((preview) => {
        try {
          preview.close();
        } catch {
          // Viewer already closed.
        }
      });

      timers.current.clear();
      urls.current.clear();
      windows.current.clear();
    };
  }, []);

  async function exportReport(show) {
    if (
      !token ||
      !siteId ||
      controllerRef.current
    ) return;

    const preview = show
      ? window.open("", "_blank")
      : null;

    if (show && !preview) {
      setError("Allow popups to show the PDF report.");
      return;
    }

    if (preview) {
      preview.opener = null;
      windows.current.add(preview);
    }

    const controller = new AbortController();
    const version = generation.current;

    controllerRef.current = controller;

    const timeout = setTimeout(
      () => controller.abort(),
      90000
    );

    setBusy(true);
    setError("");

    try {
      const params = new URLSearchParams({
        days: String(days),
        disposition: show
          ? "inline"
          : "attachment",
      });

      const response = await fetch(
        `${API_BASE_URL}/analytics/sites/${encodeURIComponent(siteId)}/report/pdf?${params}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
          signal: controller.signal,
        }
      );

      if (response.status === 403) {
        throw new Error(
          "Report export is not authorized."
        );
      }

      if (response.status === 429) {
        throw new Error(
          "Report service is busy. Please try again."
        );
      }

      if (response.status === 413) {
        throw new Error(
          "Select a shorter reporting period."
        );
      }

      if (
        !response.ok ||
        !response.headers
          .get("Content-Type")
          ?.includes("application/pdf")
      ) {
        throw new Error(
          "PDF report is currently unavailable."
        );
      }

      const blob = await response.blob();

      if (
        controller.signal.aborted ||
        version !== generation.current
      ) return;

      const url = URL.createObjectURL(blob);
      urls.current.add(url);

      if (show) {
        preview.location.replace(url);
      } else {
        const link = document.createElement("a");

        link.href = url;
        link.download =
          `Aegis-Link-Site-${siteId}-${days}Days.pdf`;

        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      const timer = setTimeout(() => {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
        timers.current.delete(timer);
      }, show ? 300000 : 30000);

      timers.current.add(timer);

    } catch (err) {
      preview?.close();

      if (version === generation.current) {
        setError(
          err.name === "AbortError"
            ? "Report generation timed out."
            : err.message
        );
      }
    } finally {
      clearTimeout(timeout);

      if (version === generation.current) {
        controllerRef.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <div className="analytics-report-actions">

      <button
        type="button"
        disabled={busy}
        onClick={() => exportReport(true)}
      >
        Show Report
      </button>

      <button
        type="button"
        disabled={busy}
        onClick={() => exportReport(false)}
      >
        Download PDF
      </button>

      {busy && (
        <span role="status">
          Generating report...
        </span>
      )}

      {error && (
        <p role="alert">{error}</p>
      )}

    </div>
  );
} 