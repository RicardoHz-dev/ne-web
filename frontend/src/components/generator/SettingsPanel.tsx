"use client";

import { useRef } from "react";
import { CircleHelp, Folder, FolderOpen, Settings } from "lucide-react";
import { StyledSelect } from "@/components/ui/StyledSelect";
import { getReportDestination, MONTHS, REPORT_DESTINATIONS, REPORT_OPTIONS } from "@/lib/demo";
import type { GeneratorConfig, ReportCode } from "@/types/generator";

interface Props {
  config: GeneratorConfig;
  disabled?: boolean;
  destinationSelected: boolean;
  choosingDestination: boolean;
  restoringDestination: boolean;
  needsDestinationPermission: boolean;
  onChooseDestination: () => void;
  onChangeDestination: () => void;
  onChange: (config: GeneratorConfig) => void;
}

const reportOptions = REPORT_OPTIONS.map((r) => ({ value: r.code, label: r.name }));
const periodOptions = MONTHS.map((month, index) => {
  const period = `2026${String(index + 1).padStart(2, "0")}`;
  return { value: period, label: `${month} 2026 · ${period}` };
}).reverse();

export function SettingsPanel({ config, disabled, onChange, destinationSelected, choosingDestination, restoringDestination, needsDestinationPermission, onChooseDestination, onChangeDestination }: Props) {
  const help = useRef<HTMLDialogElement>(null);
  const destination = config.report ? getReportDestination(config.report) : "";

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
          <div className="destination-label">
            <label id="destination-label" htmlFor="onedrive-folder">Carpeta de OneDrive <span className="required-mark">*</span></label>
            <button type="button" className="destination-help" aria-label="Ayuda para elegir la carpeta de OneDrive"
              aria-haspopup="dialog" onClick={() => help.current?.showModal()}>
              <CircleHelp size={16} aria-hidden="true" />
            </button>
          </div>
          <button id="onedrive-folder" type="button" className="ne-select-trigger"
            disabled={!config.report || disabled || restoringDestination} aria-labelledby="destination-label destination-value"
            aria-haspopup="dialog" onClick={onChooseDestination}>
            <span id="destination-value">{restoringDestination ? "Buscando carpeta…" : choosingDestination ? "Abriendo…" : needsDestinationPermission ? "Autorizar escritura" : destinationSelected ? destination : "Seleccionar carpeta"}</span>
            <FolderOpen className="ne-select-icon" size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      <dialog ref={help} className="rerun-dialog onedrive-help-dialog" aria-labelledby="onedrive-help-title">
        <div className="rerun-dialog-content">
          <span className="rerun-dialog-icon"><CircleHelp size={19} aria-hidden="true" /></span>
          <h2 id="onedrive-help-title">¿Qué carpeta debo seleccionar?</h2>
          <p>{destination ? <>Abre OneDrive - BCRP, entra en Notas de Estudios y selecciona <strong>{destination}</strong>.</>
            : "Selecciona el tipo de reporte para identificar su carpeta en OneDrive - BCRP."}</p>
          <div className="destination-example">
            <div className="destination-example-path">OneDrive - BCRP <span aria-hidden="true">›</span> Notas de Estudios</div>
            <ul aria-label="Carpetas por tipo de reporte">
              {Object.values(REPORT_DESTINATIONS).sort().map(name => (
                <li key={name} className={name === destination ? "destination-example-selected" : undefined}
                  aria-current={name === destination ? "true" : undefined}>
                  <Folder size={15} aria-hidden="true" /> {name}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="rerun-dialog-actions">
          <button type="button" className="secondary-action" onClick={() => help.current?.close()}>Cerrar</button>
          <button type="button" className="primary-action" disabled={!destination || disabled || restoringDestination} onClick={() => {
            help.current?.close();
            onChangeDestination();
          }}>{destinationSelected || needsDestinationPermission ? "Cambiar carpeta" : "Elegir carpeta"}</button>
        </div>
      </dialog>
    </section>
  );
}
