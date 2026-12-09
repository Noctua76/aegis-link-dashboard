import {useId, useState} from 'react';
import './PatrolSection.css';

// Each keyed site/section instance owns presentation state only. Hidden content
// stays mounted; toggling cannot initiate data fetching or reset existing actions.
export default function PatrolSection({siteId, sectionId, title, count, children}) {
  const [open, setOpen] = useState(false);
  const unique = useId().replaceAll(':', '');
  const id = `patrol-${encodeURIComponent(String(siteId))}-${sectionId}-${unique}`;
  return <section className="patrol-collapsible-section" data-patrol-site={siteId} data-patrol-section={sectionId}>
    <h3 className="patrol-section-heading">
      <button type="button" className="patrol-section-toggle" id={`${id}-toggle`} aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
        <span className="patrol-section-title">{title}</span><span className="patrol-section-count">{count}</span><span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
    </h3>
    <div id={id} className="patrol-section-panel" role="region" aria-labelledby={`${id}-toggle`} hidden={!open}>{children}</div>
  </section>;
}
