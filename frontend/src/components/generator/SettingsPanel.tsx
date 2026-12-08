"use client";

import { Settings } from "lucide-react";
import { StyledSelect } from "@/components/ui/StyledSelect";
import { getReportDestination, MONTHS, REPORT_OPTIONS } from "@/lib/demo";
import type { GeneratorConfig, ReportCode } from "@/types/generator";

interface Props {
  config: GeneratorConfig;
  disabled?: boolean;
  onChange: (config: GeneratorConfig) => void;
}

const reportOptions = REPORT_OPTIONS.map((r) => ({ value: r.code, label: r.name }));
const periodOptions = MONTHS.map((month, index) => {
  const period = `2026${String(index + 1).padStart(2, "0")}`;
  return { value: period, label: `${month} 2026 · ${period}` };
}).reverse();

export function SettingsPanel({ config, disabled, onChange }: Props) {
  const destination = config.report ? getReportDestination(config.report) : "Se asignará según el reporte";

  return (
    <section className="card-panel settings-panel" aria-label="Configuración general">
      <div className="settings-symbol" aria-hidden="true">
        <span className="settings-icon"><Settings size={16} /></span>
      </div>
      <div className="settings-form">
        <div className="form-row">
          <div className="form-field">
            <label htmlFor="report-type">Tipo de reporte <span className="required-mark">*</span></label>
            <StyledSelect
              id="report-type"
              value={config.report}
              disabled={disabled}
              placeholder="Seleccionar un reporte"
              options={reportOptions}
              onChange={(value) => onChange({ ...config, report: value as ReportCode })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="info-period">Período de información <span className="required-mark">*</span></label>
            <StyledSelect
              id="info-period"
              value={config.period}
              disabled={disabled}
              placeholder="Seleccionar un período"
              options={periodOptions}
              onChange={(value) => onChange({ ...config, period: value })}
            />
          </div>
        </div>
        <div className="form-field destination-field">
          <span className="auto-destination-label">Ruta de destino</span>
          <div className="auto-destination" role="status" aria-live="polite">
            <span>{destination}</span>
            {/* <span className="auto-destination-tag">Automático</span> */}
          </div>
        </div>
      </div>
    </section>
  );
}
