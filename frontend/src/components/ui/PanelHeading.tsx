import type { ReactNode } from "react";

export function PanelHeading({ eyebrow, title, description, accessory }: { eyebrow: string; title: string; description?: string; accessory?: ReactNode }) {
  return (
    <div className="panel-heading">
      <div><span className="section-eyebrow">{eyebrow}</span><h3 className="panel-title">{title}</h3>{description && <p className="panel-description">{description}</p>}</div>
      {accessory}
    </div>
  );
}
