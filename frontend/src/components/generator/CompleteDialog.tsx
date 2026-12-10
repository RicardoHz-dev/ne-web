"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Sheet,
  FileText,
  Folder,
  FolderDown,
  LoaderCircle,
} from "lucide-react";

interface Props {
  publication?: { message: string; error: boolean };
  onRetryPublication: () => void;
  folderName: string;
  documentFileName: string;
  excelFileCount: number;
  onClose: () => void;
  onDownload: () => Promise<void>;
  onDownloadExcel: () => Promise<void>;
  onDownloadWord: () => Promise<void>;
}

type DownloadTarget = "excel" | "word" | "folder";

export function CompleteDialog({
  folderName,
  publication,
  onRetryPublication,
  documentFileName,
  excelFileCount,
  onClose,
  onDownload,
  onDownloadExcel,
  onDownloadWord,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [downloading, setDownloading] = useState<DownloadTarget | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const busy = downloading !== null;

  const handleDownload = async (target: DownloadTarget, download: () => Promise<void>) => {
    setDownloadError("");
    setDownloading(target);
    try {
      await download();
      if (target === "folder") onClose();
    } catch (error) {
      setDownloadError(error instanceof Error ? error.message : "No se pudo descargar el archivo. Intenta nuevamente.");
    } finally {
      setDownloading(null);
    }
  };

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="complete-dialog"
      aria-labelledby="complete-title"
      aria-describedby="complete-description"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    >
      <div className="complete-dialog-top">
        <div className="complete-dialog-state">
          <span className="complete-dialog-icon"><Check size={16} aria-hidden="true" /></span>
          <span className="section-eyebrow">ENTREGA LISTA</span>
        </div>
        <h2 id="complete-title">Tu carpeta {folderName} está lista</h2>
        <p id="complete-description">Descarga los libros de Excel, el documento Word o la carpeta completa.</p>
      </div>

      <div className="complete-dialog-body">
        <section className="complete-folder" aria-label={`Contenido de ${folderName}`}>
          <div className="complete-folder-heading">
            <Folder size={19} aria-hidden="true" />
            <div>
              <strong>{folderName}</strong>
              <small>Carpeta de entrega · {excelFileCount + 1} archivos</small>
            </div>
          </div>
          <div className="complete-folder-label">CONTENIDO DE LA CARPETA</div>
          <div className="complete-folder-tree">
            <div className="complete-folder-row">
              <Folder size={16} aria-hidden="true" />
              <span>archivos/</span>
              <small>Carpeta</small>
            </div>
            <div className="complete-folder-row complete-folder-nested">
              <Sheet size={16} aria-hidden="true" />
              <span>Archivos Excel</span>
              <small>{excelFileCount} libros .xlsx</small>
              <button type="button" className="result-download-icon complete-file-download" disabled={busy || excelFileCount === 0}
                aria-label="Descargar todos los libros de Excel en ZIP" title="Descargar libros de Excel (.zip)"
                onClick={() => void handleDownload("excel", onDownloadExcel)}>
                {downloading === "excel" ? <LoaderCircle size={16} className="complete-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
              </button>
            </div>
            <div className="complete-folder-row">
              <FileText size={16} aria-hidden="true" />
              <span title={documentFileName}>{documentFileName}</span>
              <small>Word</small>
              <button type="button" className="result-download-icon complete-file-download" disabled={busy}
                aria-label="Descargar documento Word" title="Descargar Word (.docx)"
                onClick={() => void handleDownload("word", onDownloadWord)}>
                {downloading === "word" ? <LoaderCircle size={16} className="complete-spinner" aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
              </button>
            </div>
            {/* Salida PDF desactivada.
            <div className="complete-folder-row">
              <FileText size={16} aria-hidden="true" />
              <span>{documentFileName.replace(/\.docx$/i, ".pdf")}</span>
              <small>PDF</small>
            </div>
            */}
          </div>
        </section>
        {publication && <div className="delivery-publication">
          {publication.error
            ? <p className="complete-download-error" role="alert">{publication.message}</p>
            : <p role="status"><strong>{publication.message}</strong></p>}
          {publication.error && <button type="button" className="secondary-action" disabled={busy}
            onClick={onRetryPublication}>Reintentar guardado</button>}
        </div>}
        {downloadError && <p className="complete-download-error" role="alert">{downloadError}</p>}
      </div>

      <div className="complete-dialog-actions">
        <button type="button" className="secondary-action" disabled={busy} onClick={onClose}>Ahora no</button>
        <button type="button" className="primary-action" disabled={busy} onClick={() => void handleDownload("folder", onDownload)}>
          {downloading === "folder" ? <LoaderCircle size={16} className="complete-spinner" aria-hidden="true" /> : <FolderDown size={16} aria-hidden="true" />}
          {downloading === "folder" ? "Preparando descarga…" : "Descargar carpeta completa"}
        </button>
      </div>
    </dialog>
  );
}
