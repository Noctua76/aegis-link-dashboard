import { useId, useLayoutEffect, useRef } from "react";

import { containSettingsFocus } from "../utils/settingsModalFocus";

// Retain each existing modal's controls and close/loading rules.
export default function SettingsOverlay({ children }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const overlay = ref.current;
    const opener = document.activeElement;
    const heading = overlay.querySelector("h3, h2");
    if (heading) {
      if (!heading.id) heading.id = titleId;
      overlay.setAttribute("aria-labelledby", heading.id);
    }
    const first = [...overlay.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled])")]
      .find((element) => element.getClientRects().length > 0);
    (first || overlay).focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [titleId]);
  return <div ref={ref} className="modal-overlay" role="dialog" aria-modal="true"
    aria-label="Settings dialog" tabIndex={-1} onKeyDown={containSettingsFocus}>{children}</div>;
}
