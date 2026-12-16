import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import PageHeader from './PageHeader';
import { workspaceIdentityLabel } from '../utils/workspaceIdentity.js';

const categories = [
  ['alerts', 'Alerts & Notifications', 'Alerts & Notifications', 'Recipients, dispatch status and notification capabilities', '◉'],
  ['sites', 'Sites', 'Sites Management', 'Site configuration, profiles and patrol settings', '▦'],
  ['guards', 'Guards', 'Guards Management', 'Personnel accounts, site assignments and session configuration', '♙'],
  ['users', 'Users & Roles', 'Users & Roles', 'Dashboard accounts and backend-enforced permissions', '▤'],
  ['system', 'System', 'System', 'Integration status, protected incident rules and AI configuration', '⚙'],
  ['owner', 'Owner Tools', 'Owner Tools', 'Restricted administrative workflows', '◇'],
];

export default function SettingsWorkspace({ panels, workspaceUser }) {
  const instance = useId();
  const tabsRef = useRef(null);
  const navigationRef = useRef(null);
  const workspaceRef = useRef(null);
  const categoryChanged = useRef(false);
  const [scroll, setScroll] = useState({ overflow: false, left: false, right: false });
  const available = categories.filter(([id]) => panels[id]);
  const [chosen, setChosen] = useState('alerts');
  const selected = available.some(([id]) => id === chosen) ? chosen : available[0]?.[0];

  const revealTab = useCallback(tab => {
    const tabs = tabsRef.current;
    if (!tab || !tabs) return;
    const track = tabs.getBoundingClientRect();
    const bounds = tab.getBoundingClientRect();
    if (bounds.left < track.left + 3) tabs.scrollLeft += bounds.left - track.left - 4;
    if (bounds.right > track.right - 3) tabs.scrollLeft += bounds.right - track.right + 4;
  }, []);

  const updateScroll = useCallback(() => {
    const tabs = tabsRef.current;
    const navigation = navigationRef.current;
    if (!tabs || !navigation) return;
    const overflow = tabs.scrollWidth > navigation.clientWidth + 1;
    const left = tabs.scrollLeft > 1;
    const right = tabs.scrollWidth - tabs.clientWidth - tabs.scrollLeft > 1;
    setScroll(previous => previous.overflow === overflow && previous.left === left && previous.right === right
      ? previous : { overflow, left, right });
  }, []);

  useEffect(() => {
    const tabs = tabsRef.current;
    const navigation = navigationRef.current;
    const workspace = workspaceRef.current;
    const sidebar = workspace.closest('main')?.previousElementSibling;
    const resize = new ResizeObserver(() => {
      if (!workspace.isConnected) return;
      revealTab(tabs.querySelector('[aria-selected="true"]'));
      updateScroll();
      const stackedSidebar = sidebar?.tagName === 'ASIDE' && getComputedStyle(sidebar).position === 'sticky';
      workspace.style.setProperty('--settings-sticky-offset', stackedSidebar ? `${sidebar.offsetHeight}px` : '0px');
    });
    resize.observe(tabs);
    resize.observe(navigation);
    if (sidebar?.tagName === 'ASIDE') resize.observe(sidebar);
    return () => resize.disconnect();
  }, [revealTab, updateScroll]);

  useLayoutEffect(() => {
    if (!categoryChanged.current) return;
    categoryChanged.current = false;
    const nav = navigationRef.current.getBoundingClientRect();
    const panel = workspaceRef.current.querySelector('[data-settings-panel]:not([hidden])');
    if (panel && panel.getBoundingClientRect().top < nav.bottom) {
      window.scrollBy(0, panel.getBoundingClientRect().top - nav.bottom);
    }
  }, [selected]);

  function scrollTabs(direction) {
    const tabs = tabsRef.current;
    tabs.scrollLeft += Math.max(tabs.clientWidth * .6, 60) * direction;
  }

  function selectTab(id) {
    if (selected === id) return;
    categoryChanged.current = true;
    setChosen(id);
  }

  function tabKey(event, index) {
    const last = available.length - 1;
    const offsets = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = offsets[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    const tab = tabsRef.current.children[next];
    tab.focus({ preventScroll: true });
    revealTab(tab);
    selectTab(available[next][0]);
  }

  return (
    <div className="settings-workspace" ref={workspaceRef}>
      <PageHeader className="settings-workspace-header" title="Settings"
        subtitle="Operational configuration and system controls"
        meta={workspaceUser && <p className="settings-workspace-context">{workspaceIdentityLabel(workspaceUser, true)}</p>} />

      <div className="settings-workspace-navigation" ref={navigationRef}>
        {scroll.overflow && <button type="button" className="settings-workspace-scroll" aria-label="Scroll Settings tabs left"
          disabled={!scroll.left} onClick={() => scrollTabs(-1)}>‹</button>}
        <div className="settings-workspace-tablist" role="tablist" aria-label="Settings categories" ref={tabsRef}
          onScroll={updateScroll}>
          {available.map(([id, label, , , icon], index) => (
            <button type="button" key={id} role="tab" data-settings-category={id}
              id={`${instance}-tab-${id}`} aria-controls={`${instance}-panel-${id}`}
              aria-selected={selected === id} tabIndex={selected === id ? 0 : -1}
              onClick={event => { revealTab(event.currentTarget); selectTab(id); }} onKeyDown={event => tabKey(event, index)}>
              <span aria-hidden="true">{icon}</span>{label}
            </button>
          ))}
        </div>
        {scroll.overflow && <button type="button" className="settings-workspace-scroll" aria-label="Scroll Settings tabs right"
          disabled={!scroll.right} onClick={() => scrollTabs(1)}>›</button>}
      </div>

      {available.map(([id, , title, description]) => (
        <section key={id} className="settings-workspace-panel" data-settings-panel={id} role="tabpanel"
          id={`${instance}-panel-${id}`} aria-labelledby={`${instance}-tab-${id}`}
          tabIndex={0} hidden={id !== selected}>
          <div className="settings-workspace-section-heading">
            <div><h2>{title}</h2><p>{description}</p></div>
            {id === 'owner' && <span className="settings-workspace-chip">System Owner</span>}
          </div>
          <div className="settings-grid settings-refined settings-workspace-grid">
            {panels[id]}
          </div>
        </section>
      ))}
    </div>
  );
}
