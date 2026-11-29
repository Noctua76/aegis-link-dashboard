import { useLayoutEffect, useId, useRef } from "react";
import { containSettingsFocus, mountSettingsModal } from "../utils/settingsModalFocus";

// Native modal supplies focus containment, Escape dismissal and focus restoration.
// Children own their state; closing presentation never clears credentials.
export default function SettingsDialog({ title, children, onClose, actions, className = "" }) {
  const ref = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog.showModal();
    const unmount = mountSettingsModal(dialog, opener);
    return () => {
      if (dialog.open) dialog.close();
      unmount();
    };
  }, []);
  return (
    <dialog ref={ref} className={`settings-ux-dialog ${className}`} aria-labelledby={titleId} onKeyDown={containSettingsFocus}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="settings-ux-dialog-header">
        <h3 id={titleId}>{title}</h3>
        <button type="button" aria-label={`Close ${title}`} onClick={onClose}>×</button>
      </div>
      <div className="settings-ux-dialog-body">{children}</div>
      <div className="settings-ux-dialog-footer">
        {actions}
        <button type="button" className="secondary-button" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}
