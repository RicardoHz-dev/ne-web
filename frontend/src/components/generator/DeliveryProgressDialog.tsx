"use client";

import { useEffect, useRef } from "react";
import { FolderDown } from "lucide-react";

interface Props {
  prepared: number;
  saved: number;
  total: number;
}

export function DeliveryProgressDialog({ prepared, saved, total }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const detail = prepared < total
    ? `Preparando archivos · ${prepared} de ${total}`
    : saved < total
      ? `Archivos guardados · ${saved} de ${total}`
      : "Finalizando la entrega…";

  return (
    <dialog ref={dialog} className="rerun-dialog delivery-progress-dialog" aria-labelledby="delivery-progress-title"
      onCancel={(event) => event.preventDefault()}>
      <div className="rerun-dialog-content">
        <span className="rerun-dialog-icon"><FolderDown size={19} aria-hidden="true" /></span>
        <h2 id="delivery-progress-title">Guardando la entrega en la carpeta sincronizada</h2>
        <progress value={prepared + saved} max={total * 2 + 1} aria-label="Avance del guardado local" />
        <p role="status">{detail}</p>
      </div>
    </dialog>
  );
}
