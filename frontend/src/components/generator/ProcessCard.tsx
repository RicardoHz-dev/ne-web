"use client";

import { FileText, Sheet, LoaderCircle } from "lucide-react";
import type { StepStage } from "@/types/generator";
import { FilePicker } from "@/components/ui/FilePicker";
import { PanelHeading } from "@/components/ui/PanelHeading";

type ProcessStatus = "pending" | "validating" | "validated" | "processing" | "completed" | "error";
interface Props {
  kind: "excel" | "word";
  file: File | null;
  demo: boolean;
  stage: StepStage;
  status: ProcessStatus;
  isBusy: boolean;
  retainedFileName?: string;
  selectionNotice?: string;
  onSelectionBlocked?: () => void;
  onFileChange: (file: File | null) => void;
  onFileError: (message: string) => void;
  onRun: () => void;
}

export function ProcessCard({ kind, file, demo, stage, status, isBusy, retainedFileName, selectionNotice, onSelectionBlocked, onFileChange, onFileError, onRun }: Props) {
  const excel = kind === "excel";
  const wordBlocked = !excel && stage !== "excel" && stage !== "complete";
  const working = status === "validating" || status === "processing";
  const badgeText = wordBlocked ? "Bloqueado"
    : status === "pending" ? "Pendiente"
    : status === "validating" ? "Validando"
    : status === "validated" ? "Validado"
    : status === "processing" ? "Procesando"
    : status === "completed" ? "Completado" : "Error";
  const badgeVariant = wordBlocked ? "blocked" : status === "completed" ? "complete"
    : status === "validated" || working ? "working" : status === "error" ? "error" : "pending";
  const hint = retainedFileName
    ? `Los resultados actuales corresponden a «${retainedFileName}».`
    : wordBlocked
    ? "Disponible después de procesar el Excel."
    : status === "validating"
      ? `Se está validando el archivo ${excel ? "Excel" : "Word"}.`
      : status === "processing"
        ? excel ? "Se están generando los archivos Excel." : "Se está generando el documento Word."
        : status === "completed"
          ? excel ? "Archivos Excel generados correctamente." : "Documento Word generado correctamente."
          : status === "error"
            ? ""
            : "";
  return (
    <section className="card-panel process-card" aria-label={excel ? "Proceso uno: Excel" : "Proceso dos: Word"}>
      <PanelHeading
        eyebrow={excel ? "01 / PRIMER PROCESO" : "02 / SEGUNDO PROCESO"}
        title={excel ? "Generar cuadros y gráficos" : "Generar Word con enlaces"}
        // description={excel ? "Separa las hojas Excel y crea un consolidado." : "Sustituye marcadores {{...}} por enlaces BCRPData."}
        accessory={<span className={`process-status-badge process-status-${badgeVariant}`}>{badgeText}</span>}
      />
      <FilePicker kind={kind} file={file} demo={demo} disabled={isBusy || wordBlocked}
        selectionNotice={selectionNotice} onSelectionBlocked={onSelectionBlocked}
        onChange={onFileChange} onError={onFileError} />
      <button type="button" className={`process-button ${excel ? "process-button-excel" : "process-button-word"}`}
        disabled={isBusy || wordBlocked} onClick={onRun} aria-busy={working}
        aria-describedby={hint ? `process-hint-${kind}` : undefined}>
        {working ? <LoaderCircle size={17} className="process-spinner" aria-hidden="true" />
          : excel ? <Sheet size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}
        <span>{working ? status === "validating" ? "Validando..." : "Procesando..."
          : excel ? "Procesar Excel" : "Generar Nota"}</span>
      </button>
      {hint && <p className="process-hint" id={`process-hint-${kind}`} role="status">{hint}</p>}
    </section>
  );
}
