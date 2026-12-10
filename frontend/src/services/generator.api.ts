/**
 * Cliente HTTP del frontend para FastAPI Etapa 2.
 * Generación Excel, validación Word y motor Word de FastAPI Etapa 3.
 */
import type { GeneratorConfig, ResultRow } from "@/types/generator";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "/api/v1"
).replace(/\/+$/, "");
const backendAddress = API_BASE_URL.startsWith("/") ? "el puerto 8001" : API_BASE_URL;
const backendConnectionMessage =
  `No se pudo completar la comunicación con FastAPI. Comprueba que el backend esté disponible en ${backendAddress}.`;

export interface BackendIssue {
  code: string;
  sheet: string;
  level: "ERROR" | "ADVERTENCIA";
  message: string;
}

export interface ValidationResponse {
  delivery_id: number;
  kind: "excel" | "word";
  status: "VALIDADO" | "ERROR";
  can_process: boolean;
  rows: ResultRow[];
  issues: BackendIssue[];
  metrics: Record<string, number>;
  message: string;
}

export interface HealthResponse {
  status: string;
  phase: string;
  engine_excel: boolean;
  engine_word: boolean;
  sharepoint: boolean;
  oracle: boolean;
}

export interface DeliveryResponse {
  delivery_id: number;
  report: string;
  period: string;
  destination_folder: string;
  folder_name?: string;
  source_delivery_id?: number;
}

export interface ExecutionHistoryItem {
  delivery_id: number;
  source_delivery_id: number | null;
  created_at: string;
  started_at: string;
  completed_at: string | null;
  report: string;
  report_name: string;
  period: string;
  code_base: string;
  folder_name: string | null;
  phase: string;
  excel_status: "COMPLETADO" | "PROCESANDO" | "ERROR" | "SIN_INICIAR";
  word_status: "COMPLETADO" | "PROCESANDO" | "ERROR" | "SIN_INICIAR";
  excel_metrics: Record<string, number>;
  word_metrics: Record<string, number>;
  excel_error: string | null;
  word_error: string | null;
  excel_files: number;
  excel_source_name: string | null;
  word_source_name: string | null;
  excel_archive: string | null;
  word_archive: string | null;
  download_kind: "COMPLETO" | "EXCEL" | null;
  download_filename: string | null;
}

export function getExecutionHistory(): Promise<{ items: ExecutionHistoryItem[] }> {
  return request<{ items: ExecutionHistoryItem[] }>("/entregas/historial");
}

export function createDeliveryVersion(deliveryId: number): Promise<DeliveryResponse> {
  return request<DeliveryResponse>(`/entregas/${deliveryId}/nueva-version`, { method: "POST" });
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

function errorDetail(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || !("detail" in payload)) {
    return null;
  }
  const detail = (payload as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item: unknown) =>
        item && typeof item === "object" && "msg" in item
          ? String((item as { msg: unknown }).msg)
          : ""
      )
      .filter(Boolean);
    return messages.length ? messages.join("; ") : null;
  }
  return null;
}

async function fetchFromBackend(path: string, options: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, backendConnectionMessage);
  }
}

async function responseError(response: Response, fallback: string): Promise<ApiError> {
  const data: unknown = await response.json().catch(() => null);
  return new ApiError(
    response.status,
    errorDetail(data) ?? (response.status >= 500 ? backendConnectionMessage : fallback)
  );
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetchFromBackend(path, options);
  if (!response.ok) {
    throw await responseError(response, `Solicitud no completada (HTTP ${response.status}).`);
  }
  const data: unknown = await response.json().catch(() => null);
  return data as T;
}

export function getBackendHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

/** La API recibe SOLO report y period, nunca una ruta local OneDrive. */
export function createDelivery(
  config: Pick<GeneratorConfig, "report" | "period">
): Promise<DeliveryResponse> {
  return request<DeliveryResponse>("/entregas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ report: config.report, period: config.period }),
  });
}

/** Envía exactamente un .xlsx bajo la clave multipart `file`. */
export function validateExcel(
  deliveryId: number,
  file: File
): Promise<ValidationResponse> {
  const body = new FormData();
  body.append("file", file, file.name);
  // No definir Content-Type aquí: el navegador añade el boundary multipart.
  return request<ValidationResponse>(
    `/entregas/${deliveryId}/excel/validar`,
    { method: "POST", body }
  );
}

/** Validación Word requiere el Excel previamente generado. */
export function validateWord(
  deliveryId: number,
  file: File
): Promise<ValidationResponse> {
  const body = new FormData();
  body.append("file", file, file.name);
  return request<ValidationResponse>(
    `/entregas/${deliveryId}/word/validar`,
    { method: "POST", body }
  );
}


/** Respuesta de generación Excel y carpeta local de la entrega. */
export interface ExcelGenerationResponse {
  delivery_id: number;
  kind: "excel";
  status: "COMPLETADO";
  can_process_word: boolean;
  can_validate_word: boolean;
  folder_name: string;
  execution_date: string;
  excel_subfolder: "archivos";
  storage: "LOCAL";
  message: string;
  metrics: {
    cuadros: number;
    graficos: number;
    hojas: number;
    archivos_excel: number;
  };
  files: ExcelOutputFile[];
  rows: ResultRow[];
  zip_endpoint: string;
}

export interface ExcelOutputFile {
  name: string;
  sheet: string;
  bytes: number;
  sha256: string;
}

/** Se invoca SOLO tras validar el Excel de esta misma entrega. */
export function generateExcel(deliveryId: number): Promise<ExcelGenerationResponse> {
  return request<ExcelGenerationResponse>(`/entregas/${deliveryId}/procesar-excel`, {
    method: "POST",
  });
}

/** Obtiene un ZIP binario real, sin interpretarlo como JSON. */
export async function downloadExcelZip(deliveryId: number, fileName: string): Promise<void> {
  const response = await fetchFromBackend(`/entregas/${deliveryId}/excel/paquete`);
  if (!response.ok) {
    throw await responseError(response, "No se pudo descargar el paquete Excel.");
  }

  const blob = await response.blob();
  if (!blob.size) throw new ApiError(500, "El ZIP recibido está vacío.");
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadExcelFile(deliveryId: number, fileName: string): Promise<void> {
  return downloadBinary(deliveryId, `/excel/archivos/${encodeURIComponent(fileName)}`, fileName);
}

export interface WordGenerationResponse {
  delivery_id: number;
  kind: "word";
  status: "COMPLETADO";
  message: string;
  folder_name: string;
  storage: "LOCAL";
  rows: ResultRow[];
  metrics: { marcadores: number; enlaces: number };
  // metrics: { marcadores: number; enlaces: number; paginas_pdf: number; enlaces_pdf: number };
  files: string[];
  zip_endpoint: string;
}

export function generateWord(deliveryId: number): Promise<WordGenerationResponse> {
  return request<WordGenerationResponse>(`/entregas/${deliveryId}/procesar-word`, { method: "POST" });
}

async function binary(deliveryId: number, path: string): Promise<Blob> {
  const response = await fetchFromBackend(`/entregas/${deliveryId}${path}`);
  if (!response.ok) {
    throw await responseError(response, "No se pudo descargar el archivo.");
  }
  const blob = await response.blob();
  if (!blob.size) throw new ApiError(500, "El archivo recibido está vacío.");
  return blob;
}

export function deliveryFile(id: number, excelName?: string) {
  return binary(id, excelName ? "/excel/archivos/" + encodeURIComponent(excelName) : "/word/documento");
}

async function downloadBinary(deliveryId: number, path: string, filename: string): Promise<void> {
  const blob = await binary(deliveryId, path);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function downloadFullPackage(id: number, filename: string): Promise<void> {
  return downloadBinary(id, "/paquete", filename);
}
export function downloadWord(id: number, filename: string): Promise<void> {
  return downloadBinary(id, "/word/documento", filename);
}
// Conversión a PDF desactivada.
// export function downloadPdf(id: number, filename: string): Promise<void> {
//   return downloadBinary(id, "/word/pdf", filename);
// }

