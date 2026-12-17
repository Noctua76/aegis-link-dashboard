import './PageHeader.css';

// A full-width title row keeps its centre independent of live metadata/actions.
export default function PageHeader({eyebrow, title, subtitle, actions, meta, divider = false, className = ''}) {
  return (
    <header className={`aegis-page-header ${className}`.trim()} data-divider={divider || undefined}>
      <div className="aegis-page-heading">
        {eyebrow && <p className="aegis-page-eyebrow">{eyebrow}</p>}
        <h1 className="aegis-page-title">{title}</h1>
        {subtitle && <p className="aegis-page-subtitle">{subtitle}</p>}
      </div>
      {(actions || meta) && <div className="aegis-page-header-tools">
        {meta && <div className="aegis-page-header-meta">{meta}</div>}
        {actions && <div className="aegis-page-header-actions">{actions}</div>}
      </div>}
    </header>
  );
}
