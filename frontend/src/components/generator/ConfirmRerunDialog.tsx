"use client";

import { useEffect, useRef } from "react";
import { RotateCcw } from "lucide-react";

interface Props {
  kind: "excel" | "word";
  code: string;
  replacesWord?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmRerunDialog({ kind, code, replacesWord, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const isExcel = kind === "excel";

  return <dialog ref={ref} className={`rerun-dialog rerun-dialog-${kind}`} aria-labelledby="rerun-title" aria-describedby="rerun-description"
    onCancel={(event) => { event.preventDefault(); onCancel(); }}>
    <div className="rerun-dialog-content">
      <span className="rerun-dialog-icon"><RotateCcw size={19} aria-hidden="true" /></span>
      <h2 id="rerun-title">¿Deseas volver a procesar {isExcel ? "el Excel" : "el Word"}?</h2>
      <p id="rerun-description">
        {isExcel ? "Ya se generaron los cuadros y gráficos para el código " : "Ya hubo un procesamiento de Word para el código "}
        <strong>{code}</strong>.
        {isExcel ? " Si confirmas, volverás a generar los cuadros y gráficos con el Excel seleccionado."
          : " Si confirmas, volverás a generar la nota con el Word seleccionado y los Excel ya procesados."}
        {replacesWord && " Después tendrás que volver a procesar el Word para completar la nueva entrega."}
      </p>
    </div>
    <div className="rerun-dialog-actions">
      <button type="button" className="secondary-action" onClick={onCancel}>Cancelar</button>
      <button type="button" className="primary-action" onClick={onConfirm}>Sí, volver a procesar</button>
    </div>
  </dialog>;
}
