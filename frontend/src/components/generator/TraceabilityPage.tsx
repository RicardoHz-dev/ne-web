"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleAlert, Info, X } from "lucide-react";
import { InstitutionalHeader } from "@/components/layout/InstitutionalHeader";
import { InstitutionalFooter } from "@/components/layout/InstitutionalFooter";
import { BackToTop } from "@/components/ui/BackToTop";
import { ExecutionHistory } from "./ExecutionHistory";
import { downloadExcelZip, downloadFullPackage, type ExecutionHistoryItem } from "@/services/generator.api";

type NoticeType = "info" | "success" | "error";

export function TraceabilityPage() {
  const [message, setMessage] = useState("");
  const [noticeType, setNoticeType] = useState<NoticeType>("info");

  const notify = (text: string, type: NoticeType = "error") => {
    setNoticeType(type);
    setMessage(text);
  };

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), noticeType === "error" ? 6500 : 4500);
    return () => window.clearTimeout(timer);
  }, [message, noticeType]);

  const downloadVersion = async (item: ExecutionHistoryItem) => {
    if (!item.download_kind || !item.download_filename) {
      throw new Error("Esta ejecución todavía no tiene archivos descargables.");
    }
    const suffix = `run-${item.delivery_id}`;
    if (item.download_kind === "COMPLETO") {
      await downloadFullPackage(item.delivery_id, `${item.folder_name ?? item.code_base}_Completo_${suffix}.zip`);
    } else {
      await downloadExcelZip(item.delivery_id, `${item.folder_name ?? item.code_base}_Excel_${suffix}.zip`);
    }
  };

  const NoticeIcon = noticeType === "success" ? CheckCircle2 : noticeType === "error" ? CircleAlert : Info;

  return <div className="app-shell">
    <InstitutionalHeader />
    <main className="traceability-main">
      <section className="history-section">
        <div className="site-container">
          <ExecutionHistory refreshKey={0} onDownload={downloadVersion} onMessage={(text) => notify(text)} />
        </div>
      </section>
      {message && <div className={`app-notice app-notice-${noticeType} app-toast`} role={noticeType === "error" ? "alert" : "status"}>
        <NoticeIcon size={18} aria-hidden="true" />
        <p>{message}</p>
        <button type="button" aria-label="Cerrar aviso" onClick={() => setMessage("")}><X size={16} /></button>
      </div>}
    </main>
    <BackToTop />
    <InstitutionalFooter />
  </div>;
}
