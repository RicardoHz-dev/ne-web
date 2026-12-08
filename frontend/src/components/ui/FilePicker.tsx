
"use client";

import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";

import {
  Sheet,
  FileText,
  X,
} from "lucide-react";

// ==========================================
// PROPIEDADES
// ==========================================

interface FilePickerProps {
  kind: "excel" | "word";
  file: File | null;
  demo: boolean;
  disabled?: boolean;
  selectionNotice?: string;
  onSelectionBlocked?: () => void;
  onChange: (file: File | null) => void;
  onError: (message: string) => void;
}

// ==========================================
// COMPONENTE
// ==========================================

export function FilePicker({
  kind,
  file,
  demo,
  disabled = false,
  selectionNotice,
  onSelectionBlocked,
  onChange,
  onError,
}: FilePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const excel = kind === "excel";
  const extension = excel ? ".xlsx" : ".docx";

  const Icon = excel ? Sheet : FileText;

  // Datos ficticios utilizados en la demostración
  const fallbackName = excel
    ? "Cuadros_PBI_202606_demo.xlsx"
    : "Nota_PBI_202606_demo.docx";

  const displayName =
    file?.name ??
    (demo ? fallbackName : "Ningún archivo seleccionado");

  // ==========================================
  // VALIDACIÓN INICIAL DEL ARCHIVO
  // ==========================================

  function validateFile(selected: File): string | null {
    // Validación de extensión
    if (!selected.name.toLowerCase().endsWith(extension)) {
      return excel
        ? "Archivo no válido. Selecciona un Excel con extensión .xlsx."
        : "Archivo no válido. Selecciona un Word con extensión .docx.";
    }

    // Evitar archivos vacíos
    if (selected.size === 0) {
      return "El archivo está vacío. Selecciona otro documento.";
    }

    return null;
  }

  // ==========================================
  // PROCESAR LA SELECCIÓN
  // ==========================================

  function selectFile(selected: File) {
    if (disabled) return;
    if (selectionNotice) {
      onSelectionBlocked?.();
      return;
    }
    const validationError = validateFile(selected);

    if (validationError) {
      setError(validationError);
      onError(validationError);
      return;
    }

    // Se acepta el archivo y se informa al padre
    setError(null);
    onChange(selected);
  }

  // ==========================================
  // SELECCIÓN DESDE EL EXPLORADOR
  // ==========================================

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const selected = event.target.files?.[0];

    if (selected) {
      selectFile(selected);
    }

    // Permite volver a seleccionar el mismo archivo
    event.target.value = "";
  }

  // ==========================================
  // DRAG & DROP
  // ==========================================

  function handleDragEnter(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    event.stopPropagation();

    if (disabled) return;
    dragCounter.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    event.stopPropagation();

    event.dataTransfer.dropEffect = disabled || selectionNotice ? "none" : "copy";
  }

  function handleDragLeave(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    event.stopPropagation();

    dragCounter.current = Math.max(
      0,
      dragCounter.current - 1
    );

    if (dragCounter.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    event.stopPropagation();

    dragCounter.current = 0;
    setIsDragging(false);
    if (disabled) return;

    const files = Array.from(event.dataTransfer.files);

    if (files.length === 0) {
      return;
    }
    if (selectionNotice) {
      onSelectionBlocked?.();
      return;
    }

    // Solamente un archivo por proceso
    if (files.length > 1) {
      const message = "Solo puedes seleccionar un archivo por proceso.";
      setError(message);
      onError(message);
      return;
    }

    selectFile(files[0]);
  }

  // ==========================================
  // QUITAR ARCHIVO
  // ==========================================

  function clearFile() {
    setError(null);
    onChange(null);

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  // ==========================================
  // INFORMACIÓN DEL ARCHIVO
  // ==========================================

  const description = file
    ? `${(file.size / 1024).toFixed(1)} KB · Listo`
    : demo
      ? `${excel ? "Excel" : "Word"} de ejemplo`
      : `Archivo ${extension}`;

  return (
    <div className="file-upload-container">
      <div
        className={`file-picker file-dropzone ${
          isDragging && !disabled ? "is-dragging" : ""
        } ${error ? "has-error" : ""}`}
        data-kind={kind}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* NOMBRE E INFORMACIÓN */}
        <div className="file-picker-name">
          <Icon
            className={
              excel
                ? "file-excel-icon"
                : "file-word-icon"
            }
            size={19}
            strokeWidth={2.2}
            aria-hidden="true"
          />

          <div className="file-picker-meta">
            <span
              className="file-name"
              title={displayName}
            >
              {displayName}
            </span>

            <span className="file-picker-description">
              {description}
            </span>
          </div>
        </div>

        {/* ACCIONES */}
        <div className="file-picker-actions">
          {file && (
            <button
              type="button"
              className="file-clear"
              disabled={disabled}
              onClick={clearFile}
              title="Quitar archivo"
              aria-label="Quitar archivo"
            >
              <X size={13} />
            </button>
          )}

          <button
            type="button"
            className="button-browse"
            disabled={disabled}
            onClick={() => {
              if (selectionNotice) onSelectionBlocked?.();
              else inputRef.current?.click();
            }}
          >
            Buscar
          </button>
        </div>

        {/* INPUT REAL */}
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          disabled={disabled || Boolean(selectionNotice)}
          accept={extension}
          onChange={handleFileChange}
          aria-label={
            excel
              ? "Seleccionar Excel consolidado"
              : "Seleccionar Word original"
          }
        />

        {isDragging && !disabled && (
          <div className="file-picker-hint" role="status">
            <Icon size={20} aria-hidden="true" />
            {selectionNotice ?? `Suelta aquí tu archivo ${extension}`}
          </div>
        )}
      </div>
    </div>
  );
}
