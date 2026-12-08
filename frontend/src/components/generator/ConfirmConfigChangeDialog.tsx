"use client";

import { useEffect, useRef } from "react";
import { CircleAlert } from "lucide-react";
import { getBaseCode } from "@/lib/demo";
import type { GeneratorConfig } from "@/types/generator";

interface Props {
  current: GeneratorConfig;
  next: GeneratorConfig;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmConfigChangeDialog({ current, next, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const resetting = !next.report && !next.period;

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog ref={ref} className="rerun-dialog rerun-dialog-config" aria-labelledby="config-change-title"
      aria-describedby="config-change-description" onCancel={(event) => { event.preventDefault(); onCancel(); }}>
      <div className="rerun-dialog-content">
        <span className="rerun-dialog-icon"><CircleAlert size={19} aria-hidden="true" /></span>
        <h2 id="config-change-title">{resetting ? "¿Reiniciar el generador?" : "¿Cambiar los parámetros?"}</h2>
        <div id="config-change-description">
          <p>La entrega actual usa el reporte <strong>{current.report}</strong> y el período <strong>{current.period}</strong> ({getBaseCode(current)}).</p>
          {!resetting && <p>Los nuevos parámetros serán <strong>{next.report} · {next.period}</strong> ({getBaseCode(next)}).</p>}
          <p>Al confirmar, se quitarán los archivos seleccionados y los resultados del generador. Los archivos ya generados seguirán disponibles en Trazabilidad.</p>
        </div>
      </div>
      <div className="rerun-dialog-actions">
        <button type="button" className="secondary-action" onClick={onCancel}>Cancelar</button>
        <button type="button" className="primary-action" onClick={onConfirm}>{resetting ? "Sí, reiniciar" : "Sí, cambiar parámetros"}</button>
      </div>
    </dialog>
  );
}
