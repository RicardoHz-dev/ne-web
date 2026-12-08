"use client";

import { X, FileText, Table2, Info, Link2 } from "lucide-react";
import { useEffect } from "react";
import type { GeneratorConfig, ResultTab } from "@/types/generator";
import { getBaseCode } from "@/lib/demo";

interface Props { config: GeneratorConfig; tab: ResultTab; onClose: () => void }

export function PreviewDialog({ config, tab, onClose }: Props) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-scrim" role="presentation" onMouseDown={onClose}>
      <div className="preview-dialog" role="dialog" aria-modal="true" aria-labelledby="preview-title" onMouseDown={event => event.stopPropagation()}>
        <div className="preview-head">
          <div><span className="section-eyebrow">VISTA INFORMATIVA · NO ES UN ARCHIVO REAL</span><h2 id="preview-title">{tab === "word" ? "Vista previa de la Nota en Word" : "Vista previa de cuadros Excel"}</h2></div>
          <button className="icon-button" type="button" aria-label="Cerrar vista previa" onClick={onClose}><X size={19}/></button>
        </div>
        <div className="preview-sheet">
          <div className="preview-document-heading"><div className="fake-emblem">BCRP</div><div><strong>NOTA DE ESTUDIOS</strong><span>Representación ilustrativa · {config.report} {config.period}</span></div></div>
          <div className="preview-document-rule"/>
          <h3>{tab === "word" ? "Documento con enlaces BCRPData" : "Cuadros y gráficos generados"}</h3>
          <p className="preview-intro">Así se organizaría el contenido después del procesamiento Python. La información de este cuadro es únicamente visual.</p>
          <div className="preview-example"><Table2 size={42} strokeWidth={1.3}/><span>{tab === "word" ? "Cuadro o gráfico del Word original" : "Datos de un archivo Excel individual"}</span></div>
          <p className="preview-fake-link"><Link2 size={14}/> BCRPData/{getBaseCode(config)}C1</p>
        </div>
        <p className="preview-footnote"><Info size={16}/> Este prototipo no genera Word ni archivos Excel. La previsualización real se habilitará al conectar FastAPI.</p>
        <button type="button" className="secondary-action" onClick={onClose}><FileText size={15}/> Cerrar vista previa</button>
      </div>
    </div>
  );
}
