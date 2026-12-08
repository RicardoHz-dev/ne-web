"use client";

import { useEffect, useRef, useState } from "react";
import { X, Info, CheckCircle2, CircleAlert, RotateCcw } from "lucide-react";
import { InstitutionalHeader } from "@/components/layout/InstitutionalHeader";
import { InstitutionalFooter } from "@/components/layout/InstitutionalFooter";
import { HeroSection } from "@/components/layout/HeroSection";
import { BackToTop } from "@/components/ui/BackToTop";
import { getBaseCode } from "@/lib/demo";
import { createDelivery, validateExcel, generateExcel, validateWord, generateWord,
  createDeliveryVersion, downloadExcelZip, downloadExcelFile, downloadFullPackage, downloadWord,
  // downloadPdf,
  type ExcelOutputFile,
  type ValidationResponse } from "@/services/generator.api";
import type { GeneratorConfig, GeneratorMetrics, ResultRow, ResultsNavigation, ResultTab, StepStage } from "@/types/generator";
import { SettingsPanel } from "./SettingsPanel";
import { ProcessCard } from "./ProcessCard";
import { ResultsPanel } from "./ResultsPanel";
import { MetricsSummary } from "./MetricsSummary";
import { CompleteDialog } from "./CompleteDialog";
import { ConfirmRerunDialog } from "./ConfirmRerunDialog";
import { ConfirmConfigChangeDialog } from "./ConfirmConfigChangeDialog";

type ProcessStatus = "pending" | "validating" | "validated" | "processing" | "completed" | "error";
type NoticeType = "info" | "success" | "warning" | "error";

const INITIAL_CONFIG: GeneratorConfig = { report: "", period: "" };
const EXCEL_CONFIG_NOTICE = "Primero selecciona el tipo de reporte y el período en Configuración general.";

function allResultsResolved(rows: ResultRow[]) {
  return rows.length > 0 && rows.every((row) => row.status === "OK"
    || (row.status === "ADVERTENCIA" && row.omission === "accepted"));
}

export function GeneratorPage() {
  const [config, setConfig] = useState<GeneratorConfig>(INITIAL_CONFIG);
  const needsExcelConfig = !config.report || !config.period;
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [wordFile, setWordFile] = useState<File | null>(null);
  const [processedExcel, setProcessedExcel] = useState<File | null>(null);
  const [processedWord, setProcessedWord] = useState<File | null>(null);
  const [stage, setStage] = useState<StepStage>("idle");
  const [excelStatus, setExcelStatus] = useState<ProcessStatus>("pending");
  const [wordStatus, setWordStatus] = useState<ProcessStatus>("pending");
  const [excelResults, setExcelResults] = useState<ResultRow[]>([]);
  const [wordResults, setWordResults] = useState<ResultRow[]>([]);
  const [excelFiles, setExcelFiles] = useState<ExcelOutputFile[]>([]);
  const [excelMetrics, setExcelMetrics] = useState<Partial<GeneratorMetrics> | null>(null);
  const [excelPackageId, setExcelPackageId] = useState<number | null>(null);
  const [wordOutput, setWordOutput] = useState<{ id: number; filename: string } | null>(null);
  const wordPackageId = wordOutput?.id ?? null;
  const [outputFolderName, setOutputFolderName] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [noticeType, setNoticeType] = useState<NoticeType>("info");
  const [resultsNavigation, setResultsNavigation] = useState<ResultsNavigation | null>(null);
  const [showComplete, setShowComplete] = useState(false);
  const [pendingRerun, setPendingRerun] = useState<"excel" | "word" | null>(null);
  const [pendingConfig, setPendingConfig] = useState<GeneratorConfig | null>(null);
  const [wordHasRun, setWordHasRun] = useState(false);
  const version = useRef(0);
  const running = useRef(false);
  const navigationId = useRef(0);

  useEffect(() => () => { version.current += 1; }, []);

  const notify = (text: string, type: NoticeType = "info") => {
    setNoticeType(type);
    setMessage(text);
  };
  useEffect(() => {
    if (!message) return;
    const duration = noticeType === "warning" ? 10000 : noticeType === "error" ? 6500 : 4500;
    const timer = window.setTimeout(() => setMessage(""), duration);
    return () => window.clearTimeout(timer);
  }, [message, noticeType]);

  const navigateToResults = (target: ResultTab, reviewFilter?: ResultsNavigation["reviewFilter"]) => {
    setResultsNavigation({ target, id: ++navigationId.current, reviewFilter });
  };

  const reviewResults = (target: ResultTab, rows: ResultRow[]) => {
    const blockingRows = rows.filter((row) => row.status !== "OK");
    navigateToResults(target, blockingRows.length > 0 && blockingRows.every((row) => row.status === "ADVERTENCIA")
      ? "ADVERTENCIA" : "all");
  };

  const openResultsFromNotice = () => {
    setMessage("");
    const results = document.getElementById("resultados");
    results?.focus({ preventScroll: true });
    results?.scrollIntoView({ block: "start" });
  };

  const deliveryReady = excelStatus === "completed" && wordStatus === "completed"
    && excelPackageId !== null && excelPackageId === wordPackageId
    && allResultsResolved(excelResults) && allResultsResolved(wordResults);

  const reviewWordOmission = (sheet: string, accept: boolean) => {
    if (wordPackageId === null || wordStatus !== "completed") return;
    setWordResults((rows) => rows.map((row) => row.sheet === sheet && row.status === "ADVERTENCIA" && row.omission
      ? { ...row, omission: accept ? "accepted" : "pending" } : row));
    setShowComplete(accept);
    if (noticeType === "warning") setMessage("");
  };

  const invalidateRun = () => {
    version.current += 1;
    // No se interrumpe el cálculo servidor: se ignoran respuestas antiguas.
    setStage("idle");
    setShowComplete(false);
    setExcelStatus("pending");
    setWordStatus("pending");
    setExcelResults([]);
    setWordResults([]);
    setExcelFiles([]);
    setExcelMetrics(null);
    setExcelPackageId(null);
    setWordOutput(null);
    setProcessedExcel(null);
    setProcessedWord(null);
    setOutputFolderName(null);
    setResultsNavigation(null);
    setPendingRerun(null);
    setWordHasRun(false);
  };

  const applyConfig = (next: GeneratorConfig) => {
    setPendingConfig(null);
    setConfig(next);
    invalidateRun();
    setExcelFile(null);
    setWordFile(null);
    if (next.report && next.period) {
      notify("Parámetros completos. Ahora selecciona el archivo Excel.");
    } else {
      setMessage("");
    }
  };

  const requestConfigChange = (next: GeneratorConfig) => {
    if (running.current) return;
    if (excelPackageId !== null || wordPackageId !== null) {
      setPendingConfig(next);
      return;
    }
    applyConfig(next);
  };

  const handleFile = (kind: "excel" | "word", file: File | null) => {
    if (running.current) return;
    if (kind === "excel") setExcelFile(file);
    else setWordFile(file);
    if (file) notify(`Archivo «${file.name}» seleccionado.`);
  };

  const registerExcelError = (detail: string, rows?: ResultRow[]) => {
    setStage("idle");
    setExcelStatus("error");
    setWordStatus("pending");
    setExcelPackageId(null);
    setExcelFiles([]);
    setWordOutput(null);
    setOutputFolderName(null);
    setExcelResults(rows?.length ? rows : [{ sheet: "GENERAL", code: "—", link: "—", status: "ERROR", detail }]);
    setWordResults([]);
    notify("El procesamiento Excel encontró errores. Revisa los resultados.", "error");
  };

  const mapValidationRows = (result: ValidationResponse): ResultRow[] => {
    const rows = [...result.rows];
    for (const issue of result.issues) {
      const sheet = issue.sheet || "GENERAL";
      if (!rows.some((row) => row.sheet.toLowerCase() === sheet.toLowerCase())) {
        rows.push({ sheet, code: "—", link: "—", status: issue.level, detail: issue.message });
      }
    }
    return rows.map((row) => {
      const related = result.issues.filter((issue) => (issue.sheet || "GENERAL").toLowerCase() === row.sheet.toLowerCase());
      const hasError = related.some((issue) => issue.level === "ERROR");
      const hasWarning = related.some((issue) => issue.level === "ADVERTENCIA");
      const canOmit = result.kind === "word" && hasWarning && !hasError && row.status !== "ERROR"
        && related.every((issue) => issue.code === "HOJA_SIN_MARCADOR");
      return { ...row,
        status: hasError || row.status === "ERROR" ? "ERROR" : hasWarning ? "ADVERTENCIA" : row.status,
        detail: related.length ? related.map((issue) => issue.message).join(" · ") : row.detail,
        omission: canOmit ? "pending" : undefined,
      };
    });
  };

  const handleExcel = async (confirmedRerun = false) => {
    if (running.current) return;
    if (needsExcelConfig) {
      notify(EXCEL_CONFIG_NOTICE);
      return;
    }
    if (!excelFile) {
      notify("Debes seleccionar un archivo Excel (.xlsx) para iniciar el procesamiento.", "error");
      return;
    }
    if (excelPackageId !== null && !confirmedRerun) {
      setPendingRerun("excel");
      return;
    }
    navigateToResults("excel");
    running.current = true;
    const token = ++version.current;
    setMessage("");
    setExcelStatus("validating");
    setShowComplete(false);
    setStage("idle");
    setExcelResults([]);
    setWordResults([]);
    setExcelFiles([]);
    setWordStatus("pending");
    setExcelMetrics(null);
    setExcelPackageId(null);
    setWordOutput(null);
    setProcessedExcel(null);
    setProcessedWord(null);
    setOutputFolderName(null);
    setWordHasRun(false);

    try {
      const delivery = await createDelivery({ report: config.report, period: config.period });
      if (token !== version.current) return;
      const validation = await validateExcel(delivery.delivery_id, excelFile);
      if (token !== version.current) return;
      setExcelResults(mapValidationRows(validation));
      setExcelMetrics({ tables: validation.metrics.cuadros ?? 0, charts: validation.metrics.graficos ?? 0, sheets: validation.metrics.hojas ?? 0 });
      if (validation.status === "ERROR") {
        registerExcelError(validation.message, mapValidationRows(validation));
        return;
      }

      setExcelStatus("processing");
      const generation = await generateExcel(delivery.delivery_id);
      if (token !== version.current) return;
      if (generation.status !== "COMPLETADO") {
        throw new Error(`FastAPI devolvió un estado inesperado: ${generation.status}`);
      }
      const validationIssues = mapValidationRows(validation).filter((row) => row.status !== "OK");
      setExcelResults([...generation.rows, ...validationIssues]);
      setExcelFiles(generation.files);
      setExcelMetrics({ tables: generation.metrics.cuadros, charts: generation.metrics.graficos,
        sheets: generation.metrics.hojas, files: generation.metrics.archivos_excel });
      setExcelPackageId(delivery.delivery_id);
      setProcessedExcel(excelFile);
      setWordOutput(null);
      setOutputFolderName(generation.folder_name);
      setExcelStatus("completed");
      setStage("excel");
      notify(`Excel completado: ${generation.metrics.archivos_excel} archivos generados en ${generation.folder_name}/archivos.`, "success");
    } catch (error) {
      if (token !== version.current) return;
      registerExcelError(error instanceof Error ? error.message : "No se pudo completar el procesamiento.");
    } finally {
      running.current = false;
    }
  };

  const registerWordError = (detail: string, rows?: ResultRow[]) => {
    setWordStatus("error");
    setWordOutput(null);
    setWordResults(rows?.length ? rows : [{ sheet: "GENERAL", code: "—", link: "—", status: "ERROR", detail }]);
    setStage("excel"); // Excel se conserva, Word no se considera generado.
    notify("El procesamiento de Word encontró errores. Revisa los resultados, corrige el Word y vuelve a procesarlo.", "error");
  };

  const handleWord = async (confirmedRerun = false) => {
    if (running.current) return;
    if (stage !== "excel" && stage !== "complete") {
      notify("Primero debes completar el procesamiento Excel.", "error");
      return;
    }
    if (!wordFile) {
      // No es un error de documento; solo aviso, sin crear filas en Resultados.
      notify("Debes seleccionar un archivo Word (.docx) para generar la Nota.", "error");
      return;
    }
    if (excelPackageId === null) {
      notify("No existe una entrega Excel finalizada. Vuelve a procesar Excel.", "error");
      return;
    }
    if (wordHasRun && !confirmedRerun) {
      setPendingRerun("word");
      return;
    }
    navigateToResults("word");
    running.current = true;
    const token = ++version.current;
    let deliveryId = excelPackageId;
    setWordStatus("validating");
    setWordHasRun(true);
    setShowComplete(false);
    setExcelMetrics((prev) => ({ ...prev, markers: 0, links: 0 /* , pdfPages: 0 */ }));
    setWordResults([]);
    setWordOutput(null);
    setProcessedWord(null);
    setMessage("");
    try {
      if (confirmedRerun) {
        const newVersion = await createDeliveryVersion(excelPackageId);
        if (token !== version.current) return;
        deliveryId = newVersion.delivery_id;
        setExcelPackageId(deliveryId);
        setOutputFolderName(newVersion.folder_name ?? outputFolderName);
        setWordHasRun(true);
      }
      const validation = await validateWord(deliveryId, wordFile);
      if (token !== version.current) return;
      const validationRows = mapValidationRows(validation);
      setWordResults(validationRows);
      setExcelMetrics((prev) => ({ ...prev, markers: validation.metrics.marcadores ?? 0, links: 0 }));
      if (validation.status === "ERROR" || validationRows.some((row) => row.status === "ERROR")) {
        registerWordError(validation.message, validationRows);
        return;
      }
      setWordStatus("processing");
      const generated = await generateWord(deliveryId);
      if (token !== version.current) return;
      if (generated.status !== "COMPLETADO") throw new Error("FastAPI no confirmó la generación del Word.");
      const filename = generated.files.find((file) => file.toLowerCase().endsWith(".docx"));
      if (!filename) throw new Error("FastAPI no devolvió el nombre del documento Word.");
      const finalWordResults = [...generated.rows, ...validationRows.filter((row) => row.status !== "OK")];
      if (finalWordResults.some((row) => row.status === "ERROR")) {
        registerWordError("El Word generado contiene errores.", finalWordResults);
        return;
      }
      setWordResults(finalWordResults);
      setExcelMetrics((prev) => ({ ...prev, markers: generated.metrics.marcadores,
        links: generated.metrics.enlaces /* , pdfPages: generated.metrics.paginas_pdf */ }));
      setWordOutput({ id: deliveryId, filename });
      setProcessedWord(wordFile);
      setWordStatus("completed");
      setStage("complete");
      const excelOk = excelStatus === "completed" && allResultsResolved(excelResults);
      const wordOk = allResultsResolved(finalWordResults);
      const completeClean = excelOk && wordOk;
      setShowComplete(completeClean);
      if (!completeClean) {
        if (wordOk) reviewResults("excel", excelResults);
        else reviewResults("word", finalWordResults);
        const warningCount = [...excelResults, ...finalWordResults].filter((row) => row.status === "ADVERTENCIA").length;
        const summary = warningCount === 0 ? "Entrega pendiente de revisión."
          : warningCount === 1 ? "Entrega con 1 advertencia." : `Entrega con ${warningCount} advertencias.`;
        const nextStep = excelOk && finalWordResults.some((row) => row.omission === "pending")
          ? "Marca «No aplica» si la hoja se omite intencionalmente. Si falta por error, corrige el Word y vuelve a procesarlo."
          : excelOk ? "Corrige el Word y vuelve a procesarlo." : "Corrige los archivos observados y vuelve a procesarlos.";
        notify(`${summary} ${nextStep}`, "warning");
      }
    } catch (error) {
      if (token !== version.current) return;
      registerWordError(error instanceof Error ? error.message : "No se pudo generar el Word.");
    } finally {
      running.current = false;
    }
  };

  const downloadExcelOutput = async (fileName: string) => {
    if (excelPackageId === null) {
      notify("No hay una entrega Excel generada para descargar este archivo.", "error");
      return;
    }
    try {
      await downloadExcelFile(excelPackageId, fileName);
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo descargar el archivo Excel.", "error");
    }
  };

  const downloadGeneratedExcel = async () => {
    if (excelPackageId === null || outputFolderName === null) {
      throw new Error("Todavía no hay un ZIP Excel generado.");
    }
    await downloadExcelZip(excelPackageId, `${outputFolderName}_Excel.zip`);
  };

  const downloadFull = async () => {
    if (wordPackageId === null || !outputFolderName) {
      throw new Error("Todavía no hay una carpeta completa para descargar.");
    }
    await downloadFullPackage(wordPackageId, `${outputFolderName}.zip`);
  };

  const downloadFinalWord = async () => {
    if (!wordOutput) {
      throw new Error("Todavía no hay un documento Word para descargar.");
    }
    await downloadWord(wordOutput.id, wordOutput.filename);
  };

  const downloadFromResults = async (download: () => Promise<void>) => {
    try {
      await download();
    } catch (error) {
      notify(error instanceof Error ? error.message : "No se pudo descargar el archivo.", "error");
    }
  };
  // Conversión a PDF desactivada.
  // const downloadFinalPdf = async () => {
  //   if (wordPackageId === null || !config.report || !config.period) return;
  //   try { await downloadPdf(wordPackageId, `Nota_NE${config.report}${config.period}.pdf`); }
  //   catch (error) { notify(error instanceof Error ? error.message : "Falló la descarga PDF.", "error"); }
  // };

  const confirmRerun = () => {
    const kind = pendingRerun;
    setPendingRerun(null);
    if (kind === "excel") void handleExcel(true);
    if (kind === "word") void handleWord(true);
  };

  const isBusy = excelStatus === "validating" || excelStatus === "processing" ||
    wordStatus === "validating" || wordStatus === "processing";
  const NoticeIcon = noticeType === "success" ? CheckCircle2 : noticeType === "info" ? Info : CircleAlert;

  return (
    <div className="app-shell">
      <InstitutionalHeader />
      <main>
        <HeroSection />
        <section className="workspace-section" id="proceso">
          <div className="site-container workspace-content">
            <div className="workspace-heading">
              <div className="workspace-heading-copy">
                <span className="section-eyebrow">PARÁMETROS DEL PROCESO</span>
                <h2>CONFIGURACIÓN GENERAL</h2>
              </div>
              <button type="button" className="workspace-reset" disabled={isBusy} onClick={() => requestConfigChange(INITIAL_CONFIG)}>
                <RotateCcw size={14} aria-hidden="true" /> Limpiar
              </button>
            </div>
            <div className="generator-grid">
              <SettingsPanel config={config} disabled={isBusy} onChange={requestConfigChange} />
              <div className="generation-heading">
                <span className="section-eyebrow">PROCESAMIENTO DE EXCEL Y WORD</span>
                <h2>ESPACIO DE GENERACIÓN</h2>
              </div>
              <div className="process-stack">
                <ProcessCard kind="excel" file={excelFile} demo={false} stage={stage} status={excelStatus}
                  selectionNotice={needsExcelConfig ? EXCEL_CONFIG_NOTICE : undefined}
                  onSelectionBlocked={() => notify(EXCEL_CONFIG_NOTICE)}
                  retainedFileName={excelPackageId !== null && processedExcel !== excelFile ? processedExcel?.name : undefined}
                  isBusy={isBusy} onFileChange={(file) => handleFile("excel", file)}
                  onFileError={(text) => notify(text, "error")} onRun={() => void handleExcel()} />
                <ProcessCard kind="word" file={wordFile} demo={false} stage={stage} status={wordStatus}
                  retainedFileName={wordPackageId !== null && processedWord !== wordFile ? processedWord?.name : undefined}
                  isBusy={isBusy} onFileChange={(file) => handleFile("word", file)}
                  onFileError={(text) => notify(text, "error")} onRun={() => void handleWord()} />
              </div>
            </div>
            {message && (
              <div className={`app-notice app-notice-${noticeType} app-toast`} role={noticeType === "error" ? "alert" : "status"}>
                <NoticeIcon size={18} aria-hidden="true" />
                <div className="app-toast-content">
                  <p>{message}</p>
                  {noticeType === "warning" && <button type="button" className="app-toast-review" onClick={openResultsFromNotice}>Revisar resultados</button>}
                </div>
                <button type="button" aria-label="Cerrar aviso" onClick={() => setMessage("")}><X size={16} /></button>
              </div>
            )}
          </div>
        </section>
        <section className="results-section">
          <div className="site-container">
            <ResultsPanel key={getBaseCode(config)} demo={false} excelResults={excelResults} wordResults={wordResults}
              excelFiles={excelFiles} onDownloadExcelFile={downloadExcelOutput}
              excelGenerated={excelPackageId !== null} outputFolderName={outputFolderName}
              onDownloadExcel={() => downloadFromResults(downloadGeneratedExcel)} wordGenerated={wordPackageId !== null}
              excelSheetCount={excelMetrics?.sheets ?? 0} excelFileCount={excelMetrics?.files ?? 0}
              wordMarkerCount={excelMetrics?.markers ?? 0} wordLinkCount={excelMetrics?.links ?? 0}
              onDownloadComplete={() => downloadFromResults(downloadFull)} onDownloadWord={() => downloadFromResults(downloadFinalWord)}
              /* onDownloadPdf={downloadFinalPdf} */
              navigationRequest={resultsNavigation}
              onReviewWordOmission={reviewWordOmission} />
          </div>
        </section>
        {/* <section className="metrics-section" aria-label="Métricas del procesamiento">
          <div className="site-container">
            <MetricsSummary metrics={excelMetrics} demo={false} excelGenerated={excelPackageId !== null}
              wordGenerated={wordPackageId !== null} />
          </div>
        </section> */}
      </main>
      {showComplete && deliveryReady && outputFolderName && wordOutput && (
        <CompleteDialog folderName={outputFolderName} documentFileName={wordOutput.filename}
          excelFileCount={excelMetrics?.files ?? excelFiles.length}
          onClose={() => setShowComplete(false)}
          onDownload={downloadFull}
          onDownloadExcel={downloadGeneratedExcel}
          onDownloadWord={downloadFinalWord} />
      )}
      {pendingRerun && config.report && config.period && (
        <ConfirmRerunDialog kind={pendingRerun} code={getBaseCode(config)}
          replacesWord={pendingRerun === "excel" && wordPackageId !== null}
          onCancel={() => setPendingRerun(null)} onConfirm={confirmRerun} />
      )}
      {pendingConfig && <ConfirmConfigChangeDialog current={config} next={pendingConfig}
        onCancel={() => setPendingConfig(null)} onConfirm={() => applyConfig(pendingConfig)} />}
      <BackToTop />
      <InstitutionalFooter />
    </div>
  );
}
