const layers = [];
const selector = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]';
const controls = (root) => [...root.querySelectorAll(selector)].filter(
  (element) => element.getClientRects().length > 0 && !element.closest('[inert]')
);
const topLayer = () => layers[layers.length - 1];
const focusFirst = (root) => (controls(root)[0] || root).focus();

function updateLayers() {
  const top = topLayer()?.element;
  for (const { element } of layers) {
    const covered = element !== top && !element.contains(top);
    element.inert = covered;
    element.setAttribute('aria-modal', element === top ? 'true' : 'false');
    if (covered) element.setAttribute('aria-hidden', 'true');
    else element.removeAttribute('aria-hidden');
  }
}

function keepActiveFocus(event) {
  const top = topLayer()?.element;
  if (top && (top.tagName !== 'DIALOG' || top.open) && !top.contains(event.target)) focusFirst(top);
}

export function mountSettingsModal(element, opener = document.activeElement) {
  const entry = { element, opener };
  layers.push(entry);
  updateLayers();
  if (layers.length === 1) document.addEventListener('focusin', keepActiveFocus);
  focusFirst(element);
  return () => {
    const wasTop = topLayer() === entry;
    const index = layers.indexOf(entry);
    if (index !== -1) layers.splice(index, 1);
    element.inert = false;
    element.removeAttribute('aria-hidden');
    updateLayers();
    if (!layers.length) document.removeEventListener('focusin', keepActiveFocus);
    if (!wasTop) return;
    const next = topLayer()?.element;
    const opener = entry.opener;
    if (opener instanceof HTMLElement && opener.isConnected && !opener.closest('[inert]') && (!next || next.contains(opener))) opener.focus();
    else if (next) focusFirst(next);
  };
}

export function containSettingsFocus(event) {
  const root = event.currentTarget;
  if (event.key !== 'Tab' || topLayer()?.element !== root) return;
  const items = controls(root), first = items[0], last = items[items.length - 1];
  if (!first) { event.preventDefault(); root.focus(); return; }
  if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
    event.preventDefault(); last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault(); first.focus();
  }
}
