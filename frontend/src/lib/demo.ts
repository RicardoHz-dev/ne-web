import type { GeneratorConfig, GeneratorMetrics, ReportCode, ResultRow } from "@/types/generator";

export const REPORT_OPTIONS: Array<{ code: ReportCode; name: string }> = [
  { code: "PBI", name: "PBI · Actividad Economica" },
  { code: "INF", name: "INF · Inflacion" },
  { code: "EXP", name: "EXP · Expectativas" },
  { code: "BAL", name: "BAL · Balanza Comercial" },
  { code: "MAC", name: "MAC · Informe Macroeconomico" },
  { code: "INM", name: "INM · Mercado Inmobiliario" },
  { code: "LYC", name: "LYC · Liquidez y Credito" },
  { code: "SPNF", name: "SPNF · Sector Publico" },
];


export const REPORT_DESTINATIONS: Record< ReportCode, string> = {
  PBI: "Nota_Estudios_PBI",
  INF: "Nota_Estudios_Inflacion",
  EXP: "Nota_Estudios_Expectativas",
  BAL: "Nota_Estudios_BalanzaComercial",
  MAC: "Nota_Estudios_InformeMacroeconomico",
  INM: "Nota_Estudios_MercadoInmobiliario",
  LYC: "Nota_Estudios_LiquidezCredito",
  SPNF: "Nota_Estudios_SectorPublico",
};

export function getReportDestination(
  report: ReportCode
): string {
  return REPORT_DESTINATIONS[report];
}

export const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export const DEMO_CONFIG: GeneratorConfig = {
  report: "PBI",
  period: "202606",
  // destination: "area",
};

// Todos estos valores son estrictamente demostrativos, no obtenidos de un documento procesado.
export const DEMO_METRICS: GeneratorMetrics = {
  tables: 16,
  charts: 2,
  markers: 18,
  links: 18,
};

export const DEMO_SHEETS = ["C1", "C2", "C3", "C4", "C5", "C6", "G1", "G2"];

export function getBaseCode(config: GeneratorConfig): string {
  return `NE${config.report}${config.period}`;
}

export function getPeriodLabel(period: string): string {
  const n = Number(period.slice(-2));
  return `${MONTHS[n - 1] ?? "Período"} ${period.slice(0, 4)} · ${period}`;
}

export function getDemoResults(config: GeneratorConfig): ResultRow[] {
  const prefix = getBaseCode(config);
  return DEMO_SHEETS.map((sheet) => ({
    sheet,
    code: `${prefix}${sheet}`,
    link: `BCRPData/${prefix}${sheet}`,
    status: "OK" as const,
  }));
}
