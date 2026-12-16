import {useCallback, useId, useLayoutEffect, useRef, useState} from 'react';
import './GuardDutyPanel.css';

// Native scroll viewport plus an always-painted native range control. The latter
// stays visible even when the OS auto-hides its overlay scrollbar. No wheel hooks.
export default function GuardDutyPanel({children, label = "Guard duty cards", scrollLabel = "Scroll Guards On Duty"}) {
  const id = `guard-duty-${useId().replaceAll(':', '')}`;
  const viewport = useRef(null), cards = useRef(null), control = useRef(null);
  const [position, setPosition] = useState({top: 0, max: 0, view: 0, track: 0});
  const sync = useCallback(() => {
    const node = viewport.current;
    if (!node) return;
    const next = {top: node.scrollTop, max: Math.max(0, node.scrollHeight - node.clientHeight), view: node.clientHeight, track: control.current?.clientHeight || 0};
    setPosition(old => Object.keys(next).every(key => next[key] === old[key]) ? old : next);
  }, []);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(sync);
    for (const node of [viewport.current, cards.current, control.current]) if (node) observer.observe(node);
    sync();
    return () => observer.disconnect();
  }, [children, sync]);
  const thumb = position.max ? Math.max(24, position.track * position.view / (position.view + position.max)) : position.track;
  return <div className="guard-duty-scroll-panel">
    <div id={id} ref={viewport} className="guard-duty-grid" tabIndex={0} role="region" aria-label={label} onScroll={sync}>
      <div className="guard-duty-cards" ref={cards}>{children}</div>
    </div>
    <input ref={control} type="range" className="guard-scroll-control" orient="vertical"
      aria-label={scrollLabel} aria-orientation="vertical" aria-controls={id}
      min={0} max={position.max || 1} step={1} value={position.top} disabled={!position.max}
      aria-valuetext={position.max ? `${Math.round(position.top / position.max * 100)}% of guard list` : 'All guard cards fit in the panel'}
      style={{'--guard-scroll-thumb': `${thumb}px`}}
      onChange={event => { viewport.current.scrollTop = Number(event.target.value); }} />
  </div>;
}
