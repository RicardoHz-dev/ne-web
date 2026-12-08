"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, History, Inbox, LoaderCircle } from "lucide-react";
import { getExecutionHistory, type ExecutionHistoryItem } from "@/services/generator.api";

interface Props {
  refreshKey: number;
  onDownload: (item: ExecutionHistoryItem) => Promise<void>;
  onMessage: (message: string) => void;
}

const PAGE_SIZE = 10;

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha no disponible";
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

function statusLabel(item: ExecutionHistoryItem) {
  if (item.excel_status === "PROCESANDO" || item.word_status === "PROCESANDO") return "Procesando";
  if (item.excel_status === "ERROR" || item.word_status === "ERROR") return "Con errores";
  if (item.word_status === "COMPLETADO") return "Completado";
  if (item.excel_status === "COMPLETADO") return "Excel listo";
  return "Incompleto";
}

export function ExecutionHistory({ refreshKey, onDownload, onMessage }: Props) {
  const [items, setItems] = useState<ExecutionHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState<number | null>(null);
  const onMessageRef = useRef(onMessage);

  useEffect(() => { onMessageRef.current = onMessage; }, [onMessage]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getExecutionHistory()
      .then((response) => {
        if (!active) return;
        setItems(response.items);
        setPage(1);
      })
      .catch((error: unknown) => {
        if (active) onMessageRef.current(error instanceof Error ? error.message : "No se pudo cargar la trazabilidad.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshKey]);

  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const pageItems = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const firstRow = items.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const lastRow = Math.min(page * PAGE_SIZE, items.length);

  const handleDownload = async (item: ExecutionHistoryItem) => {
    setDownloading(item.delivery_id);
    try {
      await onDownload(item);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : "No se pudo descargar esta ejecución.");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <section className="card-panel history-panel" id="trazabilidad" aria-labelledby="history-title">
      <div className="history-heading">
        <div>
          <span className="section-eyebrow">TRAZABILIDAD / ENTREGAS ANTERIORES</span>
          <h3 id="history-title">Historial de ejecuciones</h3>
          <p>Consulta cuándo se procesó cada entrega y descarga la versión correspondiente.</p>
        </div>
        <span className="history-count">{items.length} ejecuciones</span>
      </div>

      <div className="history-table-wrap">
        <table className="history-table">
          <thead><tr>
            <th scope="col">FECHA Y HORA</th>
            <th scope="col">REPORTE / PERÍODO</th>
            <th scope="col">RESULTADOS</th>
            <th scope="col">ESTADO</th>
            <th scope="col"><span className="visually-hidden">Descargar versión</span></th>
          </tr></thead>
          <tbody>
            {pageItems.map((item) => {
              const label = statusLabel(item);
              const hasExcel = item.excel_status === "COMPLETADO";
              const markers = item.word_metrics.marcadores ?? 0;
              const links = item.word_metrics.enlaces ?? 0;
              // const pages = item.word_metrics.paginas_pdf ?? 0;
              const error = item.word_error || item.excel_error;
              return <tr key={item.delivery_id}>
                <td>
                  <strong>{formatDate(item.started_at || item.created_at)}</strong>
                  <small>Ejecución #{String(item.delivery_id).slice(-6)}{item.completed_at ? ` · Finalizó ${formatDate(item.completed_at)}` : ""}</small>
                </td>
                <td>
                  <strong>{item.code_base}</strong>
                  <small>{item.report_name} ({item.report}) · {item.period}{item.source_delivery_id ? ` · versión de #${String(item.source_delivery_id).slice(-6)}` : ""}</small>
                </td>
                <td>
                  <strong>{hasExcel ? `${item.excel_files} archivos Excel` : "Excel sin generar"}</strong>
                  <small>{item.word_status === "COMPLETADO"
                    // ? `${markers} marcadores · ${links} enlaces · ${pages} páginas PDF`
                    ? `${markers} marcadores · ${links} enlaces`
                    : item.word_status === "ERROR" ? "Word con error" : "Word pendiente"}</small>
                  <small className="history-source" title={[item.excel_source_name, item.word_source_name].filter(Boolean).join(" · ")}>
                    {item.excel_source_name ?? "Excel no registrado"}{item.word_source_name ? ` · ${item.word_source_name}` : ""}
                  </small>
                  {error && <small className="history-error-detail" title={error}>{error}</small>}
                </td>
                <td><span className={`history-status history-status-${label.toLowerCase().replaceAll(" ", "-")}`}>{label}</span></td>
                <td>
                  {item.download_kind && item.download_filename ? (
                    <button type="button" className="history-download" disabled={downloading === item.delivery_id}
                      aria-label={`Descargar versión ${item.code_base} ${item.download_kind.toLowerCase()}`}
                      title={item.download_kind === "COMPLETO" ? "Descargar Word y Excel de esta ejecución" : "Descargar Excel de esta ejecución"}
                      onClick={() => void handleDownload(item)}>
                      {downloading === item.delivery_id ? <LoaderCircle size={16} className="complete-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
                    </button>
                  ) : <span className="history-no-download" aria-label="Sin archivos descargables">—</span>}
                </td>
              </tr>;
            })}
            {!loading && items.length === 0 && <tr><td colSpan={5} className="history-empty"><Inbox size={18} aria-hidden="true" />Aún no hay ejecuciones registradas.</td></tr>}
            {loading && <tr><td colSpan={5} className="history-empty"><LoaderCircle size={17} className="complete-spinner" aria-hidden="true" />Cargando historial…</td></tr>}
          </tbody>
        </table>
      </div>

      {items.length > PAGE_SIZE && <nav className="history-pagination" aria-label="Páginas del historial">
        <span>Mostrando {firstRow}–{lastRow} de {items.length}</span>
        <div>
          <button type="button" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))}><ChevronLeft size={15} /></button>
          <span>Página {page} de {pageCount}</span>
          <button type="button" aria-label="Página siguiente" disabled={page >= pageCount} onClick={() => setPage((n) => Math.min(pageCount, n + 1))}><ChevronRight size={15} /></button>
        </div>
      </nav>}
      <div className="history-footnote"><History size={14} aria-hidden="true" /> Horas en Lima. Cada ejecución con archivos generados conserva su descarga.</div>
    </section>
  );
}
