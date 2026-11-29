import { useId, useLayoutEffect, useRef } from "react";

import { containSettingsFocus, mountSettingsModal } from "../utils/settingsModalFocus";

// Retain each existing modal's controls and close/loading rules.
export default function SettingsOverlay({ children, onClick, onMouseDown }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const overlay = ref.current;
    const heading = overlay.querySelector("h3, h2");
    if (heading) {
      if (!heading.id) heading.id = titleId;
      overlay.setAttribute("aria-labelledby", heading.id);
    }
    return mountSettingsModal(overlay);
  }, [titleId]);
  return <div ref={ref} className="modal-overlay" role="dialog" aria-modal="true"
    aria-label="Settings dialog" tabIndex={-1} onClick={onClick} onMouseDown={onMouseDown} onKeyDown={containSettingsFocus}>{children}</div>;
}
