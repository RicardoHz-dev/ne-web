import { ChartColumnIncreasing, Sheet, FileText, Link2 } from "lucide-react";
import type { GeneratorMetrics } from "@/types/generator";

interface Props {
  metrics: Partial<GeneratorMetrics> | null;
  demo: boolean;
  excelGenerated?: boolean;
  wordGenerated?: boolean;
}

export function MetricsSummary({ metrics, demo, excelGenerated = false, wordGenerated = false }: Props) {
  const isExcelValidation = !demo && metrics !== null;
  const stats = [
    { title: "EXCEL · CUADROS", label: isExcelValidation && !excelGenerated ? "Cuadros identificados" : "Cuadros generados", value: metrics?.tables ?? "—", variant: "emerald", Icon: Sheet },
    { title: "EXCEL · GRÁFICOS", label: isExcelValidation && !excelGenerated ? "Gráficos identificados" : "Gráficos generados", value: metrics?.charts === undefined ? "—" : String(metrics.charts).padStart(2, "0"), variant: "emerald", Icon: ChartColumnIncreasing },
    { title: "WORD · MARCADORES", label: "Etiquetas procesadas", value: metrics?.markers ?? "—", variant: "sky", Icon: FileText },
    { title: "WORD · ENLACES BCRP", label: "Enlaces generados", value: metrics?.links ?? "—", variant: "sky", Icon: Link2 },
  ];
  return (
    <section className="metrics-panel" aria-labelledby="metrics-title">
      <div className="metrics-header">
        <div>
          <span className="metrics-eyebrow">MÉTRICAS DE PROCESAMIENTO</span>
          <h3 id="metrics-title">{isExcelValidation && !excelGenerated ? "Resumen de elementos identificados" : "Resumen de objetos procesados"}</h3>
          <p>{isExcelValidation && !excelGenerated ? "Elementos reconocidos durante la validación; no se han generado archivos." : wordGenerated ? "Excel y Word generados localmente; respaldo SharePoint pendiente." : excelGenerated ? "Libros Excel creados correctamente; El Word está pendiente." : "Conteo de elementos y salidas generadas."}</p>
        </div>
        <span className="metrics-mode">{demo ? "DATOS DE DEMOSTRACIÓN" : wordGenerated ? "WORD COMPLETADO" : excelGenerated ? "EXCEL COMPLETADO" : isExcelValidation ? "VALIDACIÓN REAL · SIN GENERAR" : "SIN PROCESAMIENTO"}</span>
      </div>
      <div className="metrics-grid">
        {stats.map(({ title, label, value, variant, Icon }) => (
          <div key={title} className={`metric-card metric-${variant}`}>
            <div className="metric-top"><span className="metric-badge">{title}</span><Icon size={17} aria-hidden="true" /></div>
            <div>
              <div className="metric-number">{value}{title.includes("ENLACES") && metrics?.links !== undefined && <span> / {metrics.links}</span>}</div>
              <div className="metric-description">{label}</div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
