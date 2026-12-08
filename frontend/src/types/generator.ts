export type ReportCode = "PBI" | "INF" | "EXP" | "BAL" | "MAC" | "INM" | "LYC" | "SPNF";
export type StepStage = "idle" | "excel" | "complete";
export type ResultTab = "excel" | "word";
export type RowState = "OK" | "ADVERTENCIA" | "ERROR" | "PENDIENTE";
export type ResultsNavigation = { target: ResultTab; id: number; reviewFilter?: "ADVERTENCIA" | "all" };
export interface GeneratorConfig { report: ReportCode | ""; period: string }
export interface ResultRow {
  sheet: string;
  code: string;
  link: string;
  status: RowState;
  detail?: string;
  omission?: "pending" | "accepted";
}
export interface GeneratorMetrics { charts: number; tables: number; markers: number; links: number; sheets?: number; files?: number; /* pdfPages?: number */ }
