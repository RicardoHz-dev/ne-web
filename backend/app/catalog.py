"""Única fuente de verdad para las siglas y carpetas de SharePoint."""
from dataclasses import dataclass
from datetime import date
import re

@dataclass(frozen=True)
class Report:
    code: str
    name: str
    folder: str

REPORTS: dict[str, Report] = {
    "PBI": Report("PBI", "Actividad Económica", "Nota_Estudios_PBI"),
    "INF": Report("INF", "Inflación", "Nota_Estudios_Inflacion"),
    "EXP": Report("EXP", "Expectativas Macro.", "Nota_Estudios_Expectativas"),
    "BAL": Report("BAL", "Balanza Comercial", "Nota_Estudios_BalanzaComercial"),
    "MAC": Report("MAC", "Informe Macroeconómico", "Nota_Estudios_InformeMacroeconomico"),
    "INM": Report("INM", "Mercado Inmobiliario", "Nota_Estudios_MercadoInmobiliario"),
    "LYC": Report("LYC", "Liquidez y Crédito", "Nota_Estudios_LiquidezCredito"),
    "SPNF": Report("SPNF", "Sector Público", "Nota_Estudios_SectorPublico"),
}

PERIOD_PATTERN = re.compile(r"^\d{4}(0[1-9]|1[0-2])$")
MONTH_ABBREVIATIONS = ("Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic")


def base_code(report: str, period: str) -> str:
    return f"NE{report}{period}"


def processed_word_filename(report: str, period: str) -> str:
    month = MONTH_ABBREVIATIONS[int(period[4:]) - 1]
    return f"NotaEstudio_{report}_{month}{period[2:4]}_procesado.docx"


def sharepoint_folder_name(report: str, day: date) -> str:
    """El nombre depende de la FECHA DE EJECUCIÓN, no del período."""
    return f"NE_{report}_{day:%Y%m%d}"


