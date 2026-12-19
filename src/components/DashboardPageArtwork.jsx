import { useLayoutEffect, useRef, useState } from 'react';
import alerts from '../assets/settings/aegis-settings-alerts.webp';
import sites from '../assets/settings/aegis-settings-sites.webp';
import guards from '../assets/settings/aegis-settings-guards.webp';
import users from '../assets/settings/aegis-settings-users.webp';
import system from '../assets/settings/aegis-settings-system.webp';
import companies from '../assets/dashboard/Aegis-Link-Companies-Artwork.svg';
import './DashboardPageArtwork.css';

const pages = {
  Companies: { theme: 'owner', image: companies, vector: true },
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
  // The same artwork grid spans the footer band and any adjoining gaps.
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
  return { width: origin.width, height: bottom - top };
}

export default function DashboardPageArtwork({ menu }) {
  const slotRef = useRef(null);
  const layerRef = useRef(null);
  const firstTileRef = useRef(null);
  const [tileGrid, setTileGrid] = useState({ columns: 1, rows: 1 });
  const artwork = Object.hasOwn(pages, menu) ? pages[menu] : null;

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const layer = layerRef.current;
    const firstTile = firstTileRef.current;
    if (!slot || !layer) return;

    const page = slot.previousElementSibling;
    const footer = slot.nextElementSibling;
    if (!page || !footer) return;

    let grids = [];
    let frame;
    const measure = () => {
      const gapFor = artwork.theme === 'alerts' ? shorterColumn : vacantTrack;
      const area = placeArtwork(layer, slot, page, footer, grids.map(gapFor));
      if (!area || !firstTile) return;
      const { naturalWidth, naturalHeight } = firstTile;
      if (!naturalWidth || !naturalHeight) return;

      // Limit the painted size to the source resolution, even on high-density displays.
      const columns = Math.ceil(area.width * window.devicePixelRatio / naturalWidth);
      const tileHeight = (area.width / columns) * (naturalHeight / naturalWidth);
      const rows = Math.ceil(area.height / tileHeight);
      setTileGrid(current => current.columns === columns && current.rows === rows
        ? current : { columns, rows });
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
    const watchDensity = () => window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    let density = firstTile ? watchDensity() : null;
    function onDensityChange() {
      density.removeEventListener('change', onDensityChange);
      density = watchDensity();
      density.addEventListener('change', onDensityChange);
      schedule();
    }

    firstTile?.addEventListener('load', schedule);
    density?.addEventListener('change', onDensityChange);
    observeLayout();
    measure();

    const changes = artwork.grid ? new MutationObserver(() => {
      observeLayout();
      schedule();
    }) : null;
    if (changes) changes.observe(page, { childList: true, subtree: true });

    return () => {
      cancelAnimationFrame(frame);
      firstTile?.removeEventListener('load', schedule);
      density?.removeEventListener('change', onDensityChange);
      changes?.disconnect();
      resize.disconnect();
    };
  }, [artwork]);

  if (!artwork) return null;

  return (
    <div className="dashboard-page-artwork" aria-hidden="true" ref={slotRef}>
      <div className="dashboard-page-artwork-layer" data-theme={artwork.theme} ref={layerRef} hidden>
        {artwork.vector ? (
          <img className="dashboard-page-artwork-composition" src={artwork.image} alt="" decoding="async" />
        ) : (
          <div className="dashboard-page-artwork-tiles" style={{
            gridTemplateColumns: `repeat(${tileGrid.columns}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${tileGrid.rows}, minmax(0, 1fr))`,
          }}>
            {Array.from({ length: tileGrid.columns * tileGrid.rows }, (_, index) => {
              const row = Math.floor(index / tileGrid.columns);
              const column = index % tileGrid.columns;
              // Reflect adjoining tiles so the image meets itself at each edge.
              return <img key={`${artwork.theme}-${row}-${column}`} ref={index === 0 ? firstTileRef : null}
                src={artwork.image} alt="" decoding="async"
                style={{ scale: `${column % 2 ? -1 : 1} ${row % 2 ? -1 : 1}` }} />;
            })}
          </div>
        )}
      </div>
    </div>
  );
}
