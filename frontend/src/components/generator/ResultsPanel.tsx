"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, Download, Inbox, LoaderCircle } from "lucide-react";
import { StyledSelect } from "@/components/ui/StyledSelect";
import type { ExcelOutputFile } from "@/services/generator.api";
import type {
  ResultRow,
  ResultsNavigation,
  ResultTab,
  RowState,
} from "@/types/generator";

interface Props {
  demo: boolean;
  excelProcessing: boolean;
  wordProcessing: boolean;
  excelResults: ResultRow[];
  wordResults: ResultRow[];
  excelFiles: ExcelOutputFile[];
  onDownloadExcelFile: (fileName: string) => Promise<void> | void;
  excelGenerated: boolean;
  outputFolderName: string | null;
  onDownloadExcel: () => Promise<void> | void;
  wordGenerated: boolean;
  excelSheetCount: number;
  excelFileCount: number;
  wordMarkerCount: number;
  wordLinkCount: number;
  onDownloadComplete: () => Promise<void> | void;
  onDownloadWord: () => Promise<void> | void;
  // onDownloadPdf: () => Promise<void> | void;
  navigationRequest: ResultsNavigation | null;
  onReviewWordOmission: (sheet: string, accept: boolean) => void;
}

const statusOptions = [
  { value: "all", label: "Todos los estados" },
  { value: "OK", label: "Correcto (OK)" },
  { value: "ADVERTENCIA", label: "Advertencia" },
  { value: "ERROR", label: "Error" },
];

function StateBadge({ status, omitted }: { status: RowState; omitted?: boolean }) {
  return <span className={`state-pill state-${status.toLowerCase()}${omitted ? " state-advertencia-omitida" : ""}`}>
    {status}{omitted && <span className="visually-hidden"> (omitida)</span>}
  </span>;
}

function getResultDetail(row: ResultRow) {
  if (row.detail?.trim()) return row.detail;
  switch (row.status) {
    case "OK":
      return "Sin observaciones";
    case "ADVERTENCIA":
      return "Revisar las observaciones del procesamiento.";
    case "ERROR":
      return "Se detectó un error de procesamiento.";
    case "PENDIENTE":
      return "Pendiente de procesamiento o validación.";
    default:
      return "Sin detalle disponible.";
  }
}

export function ResultsPanel({
  demo,
  excelProcessing,
  wordProcessing,
  excelResults,
  wordResults,
  excelFiles,
  onDownloadExcelFile,
  excelGenerated,
  outputFolderName,
  onDownloadExcel,
  wordGenerated,
  excelSheetCount,
  excelFileCount,
  wordMarkerCount,
  wordLinkCount,
  onDownloadComplete,
  onDownloadWord,
  // onDownloadPdf,
  navigationRequest,
  onReviewWordOmission,
}: Props) {
  const [tab, setTab] = useState<ResultTab>("excel");
  const [statusFilter, setStatusFilter] = useState<"all" | RowState>("all");
  const lastNavigation = useRef<number>(0);

  const showWord = tab === "word";
  const processing = showWord ? wordProcessing : excelProcessing;
  const rows = showWord ? wordResults : excelResults;
  const priority: Record<RowState, number> = { ERROR: 0, ADVERTENCIA: 1, PENDIENTE: 2, OK: 3 };
  const visibleRows = rows.filter(
    (row) => statusFilter === "all" || row.status === statusFilter
  ).sort((a, b) => priority[a.status] - priority[b.status]);
  const generatedExcelView = excelGenerated && !showWord;
  const isRealExcelValidation = !demo && !showWord && rows.length > 0;
  const canDownloadExcel = !showWord && excelGenerated && !demo;

  useEffect(() => {
    if (!navigationRequest || navigationRequest.id === lastNavigation.current) {
      return;
    }
    lastNavigation.current = navigationRequest.id;
    setTab(navigationRequest.target);
    setStatusFilter(navigationRequest.reviewFilter ?? "all");
  }, [navigationRequest]);

  return (
    <section
      id="resultados"
      aria-labelledby="results-title"
      tabIndex={-1}
    >
      <div className="results-heading">
        <div>
          <span className="section-eyebrow">ARCHIVOS Y VALIDACIONES</span>
          <h2 id="results-title">RESULTADOS DE PROCESAMIENTO</h2>
        </div>

        <div className="results-controls">
          <div className="tab-group" role="tablist" aria-label="Tipo de resultado">
            <button
              type="button"
              role="tab"
              aria-selected={!showWord}
              className={!showWord ? "tab-active" : ""}
              onClick={() => setTab("excel")}
            >
              Excel
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={showWord}
              className={showWord ? "tab-active" : ""}
              onClick={() => setTab("word")}
            >
              Word
            </button>
          </div>

          <div className="results-status-filter">
            <label className="visually-hidden" htmlFor="status-filter">
              Filtrar resultados por estado
            </label>
            <StyledSelect
              id="status-filter"
              value={statusFilter}
              onChange={(value) => setStatusFilter(value as "all" | RowState)}
              options={statusOptions}
            />
          </div>
        </div>
      </div>

      <div className="card-panel results-panel">
        <div className="table-section-head">
          <strong>
            {showWord
              ? "DETALLE DE PROCESAMIENTO DE LA NOTA DE ESTUDIO"
              : isRealExcelValidation && !excelGenerated
                ? "DETALLE DE VALIDACIÓN DEL EXCEL"
                : "DETALLE DE CUADROS Y GRÁFICOS GENERADOS"}
          </strong>
          <span aria-live="polite">
            {showWord
              ? `${wordMarkerCount} marcadores identificados${wordGenerated ? ` · ${wordLinkCount} enlaces insertados` : ""}`
              : `${excelSheetCount} hojas identificadas${excelGenerated ? ` · ${excelFileCount} archivos Excel creados` : ""}`}
          </span>
        </div>

        <div className="results-table-wrap">
          <table className={`results-table results-table--uniform ${generatedExcelView ? "results-table--excel-generated" : ""}`}>
            {/* Excel generado conserva sus columnas previas y añade descarga individual. */}
            <colgroup>
              <col className="ne-col-sheet" />
              <col className="ne-col-link" />
              <col className="ne-col-status" />
              <col className="ne-col-detail" />
              {generatedExcelView && <col className="ne-col-download" />}
            </colgroup>
            <thead>
              <tr>
                <th scope="col">HOJA</th>
                <th scope="col">ENLACE</th>
                <th scope="col" className="result-status-cell">ESTADO</th>
                <th scope="col">DETALLE</th>
                {generatedExcelView && <th scope="col"><span className="visually-hidden">Descarga individual</span></th>}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row, index) => {
                const file = excelFiles.find((item) => item.sheet.toLocaleLowerCase() === row.sheet.toLocaleLowerCase());
                const canReviewOmission = showWord && wordGenerated && row.status === "ADVERTENCIA" && row.omission;
                const omissionAccepted = canReviewOmission && row.omission === "accepted";
                return (
                <tr key={`${tab}-${row.sheet}-${index}`}>
                  <td className="result-sheet" title={row.sheet}>
                    {row.sheet}
                  </td>
                  <td className="result-link" title="Referencia prevista de BCRPData; no implica publicación verificada">
                    {row.link || "—"}
                  </td>
                  <td className="result-status-cell">
                    <StateBadge status={row.status} omitted={omissionAccepted} />
                  </td>
                  <td className="result-detail">
                    <span className={`result-detail-message result-detail-${row.status.toLowerCase()}${canReviewOmission ? " result-detail-with-action" : ""}`}>
                      {row.status === "ERROR" && <CircleAlert size={14} aria-hidden="true" />}
                      {omissionAccepted ? <s className="result-detail-omitido">{getResultDetail(row)}</s> : getResultDetail(row)}
                      {canReviewOmission && (
                        <button type="button" className="result-omission-action"
                          data-accepted={omissionAccepted}
                          aria-label={omissionAccepted ? `Deshacer omisión de ${row.sheet}` : `Marcar ${row.sheet} como no aplica`}
                          onClick={() => onReviewWordOmission(row.sheet, !omissionAccepted)}>
                          {omissionAccepted ? "Deshacer" : "No aplica"}
                        </button>
                      )}
                    </span>
                  </td>
                  {generatedExcelView && <td className="result-download-cell">
                    {file && <button type="button" className="result-download-icon" onClick={() => void onDownloadExcelFile(file.name)} aria-label={`Descargar ${file.name}`} title={file.name}>
                      <Download size={17} aria-hidden="true" />
                    </button>}
                  </td>}
                </tr>
              );})}
              {visibleRows.length === 0 && (
                <tr>
                  <td colSpan={generatedExcelView ? 5 : 4} className="empty-results">
                    {processing ? <LoaderCircle size={20} className="process-spinner" aria-hidden="true" /> : <Inbox size={20} />}
                    <span role="status">
                      {processing ? "Procesando…" : rows.length === 0
                        ? "Todavía no hay resultados para este proceso."
                        : "No hay registros con el estado seleccionado."}
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {(rows.length > 0 || wordGenerated || canDownloadExcel) && <div className="results-footer">
          <p>
            {wordGenerated
              ? `Archivos Excel y Word disponibles en ${outputFolderName ?? "la carpeta local de entrega"}.`
              : isRealExcelValidation && excelGenerated
                ? `Archivos Excel guardados localmente en ${outputFolderName ?? "la carpeta de entrega"}/archivos.`
                : showWord && rows.length > 0
                  ? "Revisa los errores del Word. No se generaron documentos definitivos si hay fallas críticas."
                  : isRealExcelValidation
                    ? "Validación Excel realizada por FastAPI. No se han generado los documentos."
                    : null}
          </p>
          <div className="results-actions">
            {showWord && wordGenerated && (
              <>
                <button type="button" className="secondary-action" onClick={() => void onDownloadWord()}>
                  <Download size={14} /> Descargar Word
                </button>
                {/* Salida PDF desactivada.
                <button type="button" className="secondary-action" onClick={() => void onDownloadPdf()}>
                  <Download size={14} /> PDF
                </button>
                */}
                <button type="button" className="primary-action" onClick={() => void onDownloadComplete()}>
                  <Download size={14} /> Descargar entrega (.zip)
                </button>
              </>
            )}
            {canDownloadExcel && (
              <button type="button" className="primary-action" onClick={() => void onDownloadExcel()}>
                <Download size={14} /> Descargar Excel (.zip)
              </button>
            )}
          </div>
        </div>}
      </div>

    </section>
  );
}
