import { useLayoutEffect, useRef } from 'react';
import alerts from '../assets/settings/aegis-settings-alerts.webp';
import sites from '../assets/settings/aegis-settings-sites.webp';
import guards from '../assets/settings/aegis-settings-guards.webp';
import users from '../assets/settings/aegis-settings-users.webp';
import system from '../assets/settings/aegis-settings-system.webp';
import owner from '../assets/settings/aegis-settings-owner.webp';
import './DashboardPageArtwork.css';

const pages = {
  Companies: { theme: 'owner', image: owner },
  'Live Incidents': { theme: 'alerts', image: alerts, grid: '.li-layout' },
  'Event Logs': { theme: 'guards', image: guards },
  'Admin Audit Logs': { theme: 'users', image: users },
  Sites: { theme: 'sites', image: sites, grid: '.sites-grid' },
  'System Status': { theme: 'system', image: system, grid: '.system-status-grid' },
};

function vacantTrack(grid) {
  const last = grid.lastElementChild?.getBoundingClientRect();
  if (!last?.width || !last.height) return null;

  const bounds = grid.getBoundingClientRect();
  const gutter = parseFloat(getComputedStyle(grid).columnGap) || 0;
  const left = last.right + gutter;
  return { left, right: bounds.right, top: last.top, bottom: bounds.bottom };
}

function shorterColumn(grid) {
  const [left, right] = Array.from(grid.children, el => el.getBoundingClientRect());
  if (!left?.width || !right?.width || left.right > right.left) return null;

  const short = left.bottom < right.bottom ? left : right;
  return { left: short.left, right: short.right, top: short.bottom, bottom: Math.max(left.bottom, right.bottom) };
}

function placeArtwork(layer, slot, page, footer, gaps) {
  const origin = slot.getBoundingClientRect();
  const bottom = footer.getBoundingClientRect().top;
  const padding = parseFloat(getComputedStyle(page).paddingBottom) || 0;
  const contentEnd = page.getBoundingClientRect().bottom - padding;
  const rectangles = [
    { left: origin.left, right: origin.right, top: contentEnd, bottom },
    ...gaps.filter(Boolean),
  ].map(rect => ({
    left: Math.max(rect.left, origin.left),
    right: Math.min(rect.right, origin.right),
    top: rect.top,
    bottom: Math.min(rect.bottom, bottom),
  })).filter(rect => rect.right > rect.left && rect.bottom > rect.top);

  if (!rectangles.length || !origin.width) {
    layer.hidden = true;
    return;
  }

  const top = Math.min(...rectangles.map(rect => rect.top));
  // One image spans all the open rectangles, including gaps above the footer band.
  const path = rectangles.map(rect => {
    const x1 = rect.left - origin.left;
    const x2 = rect.right - origin.left;
    const y1 = rect.top - top;
    const y2 = rect.bottom - top;
    return `M ${x1} ${y1} H ${x2} V ${y2} H ${x1} Z`;
  }).join(' ');
  layer.style.top = `${top - origin.top}px`;
  layer.style.height = `${bottom - top}px`;
  layer.style.clipPath = `path("${path}")`;
  layer.hidden = false;
}

export default function DashboardPageArtwork({ menu }) {
  const slotRef = useRef(null);
  const layerRef = useRef(null);
  const artwork = Object.hasOwn(pages, menu) ? pages[menu] : null;

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const layer = layerRef.current;
    if (!slot || !layer) return;

    const page = slot.previousElementSibling;
    const footer = slot.nextElementSibling;
    if (!page || !footer) return;

    let grids = [];
    let frame;
    const measure = () => {
      const gapFor = artwork.theme === 'alerts' ? shorterColumn : vacantTrack;
      placeArtwork(layer, slot, page, footer, grids.map(gapFor));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const resize = new ResizeObserver(schedule);
    const observeLayout = () => {
      grids = artwork.grid ? Array.from(page.querySelectorAll(artwork.grid)) : [];
      resize.disconnect();
      for (const element of [slot, page, footer, ...grids]) resize.observe(element);
      for (const grid of grids) {
        const cards = artwork.theme === 'alerts' ? Array.from(grid.children) : [grid.lastElementChild];
        for (const card of cards.filter(Boolean)) resize.observe(card);
      }
    };
    observeLayout();
    measure();

    const changes = artwork.grid ? new MutationObserver(() => {
      observeLayout();
      schedule();
    }) : null;
    if (changes) changes.observe(page, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      changes?.disconnect();
      resize.disconnect();
    };
  }, [artwork]);

  if (!artwork) return null;

  return (
    <div className="dashboard-page-artwork" aria-hidden="true" ref={slotRef}>
      <div className="dashboard-page-artwork-layer" data-theme={artwork.theme} ref={layerRef} hidden>
        <img src={artwork.image} alt="" decoding="async" />
      </div>
    </div>
  );
}
