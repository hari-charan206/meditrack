export default function PageHeader({ eyebrow, title, accent, subtitle, actions }) {
  return (
    <div className="page-head row-between">
      <div>
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1 className="page-title">
          {title} {accent && <em>{accent}</em>}
        </h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="row">{actions}</div>}
    </div>
  );
}
