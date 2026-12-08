"""Validación de estructura Office Open XML, sin alterar documentos."""
from __future__ import annotations
from collections import Counter
from pathlib import Path
import posixpath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile, BadZipFile

from .catalog import base_code
from .schemas import ResultRow, ValidationIssue

XL_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
SHEET_NAME = re.compile(r"^(?:C|G)[1-9]\d*$", re.I)
MARKER = re.compile(r"\{\{\s*([^{}]*?)\s*\}\}")
MAX_UNCOMPRESSED = 350 * 1024 * 1024
MAX_ZIP_ENTRIES = 3000
PACKAGE_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
OFFICE_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"

class OfficeValidation:
    def __init__(self, rows: list[ResultRow], issues: list[ValidationIssue], metrics: dict):
        self.rows = rows
        self.issues = issues
        self.metrics = metrics

    @property
    def valid(self) -> bool:
        return not any(x.level == "ERROR" for x in self.issues)


def _issue(code: str, sheet: str, level: str, message: str) -> ValidationIssue:
    return ValidationIssue(code=code, sheet=sheet, level=level, message=message)


def _office_zip(path: Path, needed: str):
    """Comprueba ZIP y límites antes de leer XML (no extrae archivos)."""
    try:
        archive = ZipFile(path)
        entries = archive.infolist()
        if len(entries) > MAX_ZIP_ENTRIES or sum(x.file_size for x in entries) > MAX_UNCOMPRESSED:
            archive.close()
            raise ValueError("El archivo Office supera los límites estructurales permitidos")
        names = set(archive.namelist())
        if needed not in names or "[Content_Types].xml" not in names:
            archive.close()
            raise ValueError("El documento no contiene la estructura Office esperada")
        return archive
    except (BadZipFile, OSError) as exc:
        raise ValueError("No es un archivo Office válido o está dañado") from exc


def validate_excel(path: Path, report: str, period: str) -> OfficeValidation:
    issues: list[ValidationIssue] = []
    rows: list[ResultRow] = []
    try:
        with _office_zip(path, "xl/workbook.xml") as z:
            root = ET.fromstring(z.read("xl/workbook.xml"))
            sheets = root.findall(f".//{{{XL_NS}}}sheet")
            # Comprobación adicional: los nombres declarados en el libro deben
            # apuntar a partes de hoja existentes, no ser XML inventado.
            rels_name = "xl/_rels/workbook.xml.rels"
            if rels_name not in z.namelist():
                raise ValueError("Falta la relación de hojas xl/_rels/workbook.xml.rels")
            rels_root = ET.fromstring(z.read(rels_name))
            sheet_targets = {}
            for rel in rels_root.findall(f".//{{{PACKAGE_REL_NS}}}Relationship"):
                if rel.attrib.get("Type", "").endswith("/worksheet"):
                    raw_target = rel.attrib.get("Target", "")
                    target = (raw_target.lstrip("/") if raw_target.startswith("/")
                              else posixpath.normpath(posixpath.join("xl", raw_target)))
                    sheet_targets[rel.attrib.get("Id")] = target
            visible = [s.attrib.get("name", "") for s in sheets
                       if s.attrib.get("state", "visible") == "visible"
                       and s.attrib.get("name", "").strip().casefold() != "lista"]
            if not visible:
                issues.append(_issue("SIN_HOJAS", "GENERAL", "ERROR",
                                     "No se encontraron hojas visibles procesables"))
            code_base = base_code(report, period)
            for sheet in sheets:
                name = sheet.attrib.get("name", "")
                if name not in visible:
                    continue
                code = f"{code_base}{name}"
                compatible = bool(SHEET_NAME.fullmatch(name))
                relation = sheet.attrib.get(f"{{{OFFICE_REL_NS}}}id")
                target = sheet_targets.get(relation)
                exists = bool(target and target in z.namelist())
                if not compatible:
                    issues.append(_issue("NOMBRE_HOJA", name, "ERROR",
                                         "Se esperaba una hoja C1, C2, G1, G2, etc."))
                if not exists:
                    issues.append(_issue("HOJA_NO_ENCONTRADA", name, "ERROR",
                                         "La hoja declarada no tiene un archivo XML válido asociado."))
                rows.append(ResultRow(
                    sheet=name, code=code, link=f"BCRPData/{code}",
                    status="OK" if compatible and exists else "ERROR",
                    detail=("Estructura de hoja reconocida; archivo individual todavía NO generado."
                            if compatible and exists else "La hoja no cumple los requisitos estructurales."),
                ))
            counts = {
                "cuadros": sum(bool(re.fullmatch(r"C[1-9]\d*", s, re.I)) for s in visible),
                "graficos": sum(bool(re.fullmatch(r"G[1-9]\d*", s, re.I)) for s in visible),
                "hojas": len(visible),
            }
            # No se asume que haya exactamente 16 cuadros ni 7 gráficos.
            return OfficeValidation(rows, issues, counts)
    except (ValueError, ET.ParseError, KeyError, BadZipFile) as exc:
        issues.append(_issue("EXCEL_INVALIDO", "GENERAL", "ERROR", str(exc)))
        return OfficeValidation(
            [ResultRow(sheet="GENERAL", code="—", link="—", status="ERROR", detail=str(exc))],
            issues, {"cuadros": 0, "graficos": 0, "hojas": 0}
        )


def _word_markers(z: ZipFile) -> list[str]:
    parts = [name for name in z.namelist() if name == "word/document.xml"
             or re.fullmatch(r"word/(?:header|footer)\d+\.xml", name)]
    found: list[str] = []
    for name in parts:
        root = ET.fromstring(z.read(name))
        # Reconstruye el texto dentro de cada párrafo incluso cuando el marcador
        # está dividido en varios runs XML.
        for p in root.iter(f"{{{WORD_NS}}}p"):
            paragraph_text = "".join(
                node.text or "" for node in p.iter(f"{{{WORD_NS}}}t")
            )
            found.extend(m.group(1).strip() for m in MARKER.finditer(paragraph_text))
    return found


def validate_word(path: Path, report: str, period: str,
                  excel_sheets: list[str]) -> OfficeValidation:
    issues: list[ValidationIssue] = []
    rows: list[ResultRow] = []
    try:
        with _office_zip(path, "word/document.xml") as z:
            markers = _word_markers(z)
    except (ValueError, ET.ParseError, KeyError, BadZipFile) as exc:
        issues.append(_issue("WORD_INVALIDO", "GENERAL", "ERROR", str(exc)))
        return OfficeValidation(
            [ResultRow(sheet="GENERAL", code="—", link="—", status="ERROR", detail=str(exc))],
            issues, {"marcadores": 0, "enlaces_previstos": 0}
        )

    expected = {s.casefold(): s for s in excel_sheets}
    seen: Counter[str] = Counter()
    linked = set()
    for raw in markers:
        label = raw.strip()
        key = label.casefold()
        seen[key] += 1
        is_consolidated = key == "consolidado"
        exists = key in expected or is_consolidated
        canonical = "consolidado" if is_consolidated else expected.get(key, label)
        code = base_code(report, period) + ("" if is_consolidated else canonical)
        if not exists:
            issues.append(_issue("MARCADOR_HUERFANO", label, "ERROR",
                                 f"El marcador {{{{{label}}}}} no corresponde a una hoja Excel."))
        if seen[key] > 1:
            issues.append(_issue("MARCADOR_DUPLICADO", label, "ERROR",
                                 f"El marcador {{{{{label}}}}} aparece repetido."))
        status = "OK" if exists and seen[key] == 1 else "ERROR"
        rows.append(ResultRow(
            sheet=canonical, code=code if exists else "—",
            link=f"BCRPData/{code}" if exists else "—",
            status=status,
            detail=("Marcador y hoja identificados; el Word aún está pendiente de generar."
                    if status == "OK" else "Marcador sin correspondencia o duplicado."),
        ))
        if exists and not is_consolidated:
            linked.add(key)
    if not markers:
        issues.append(_issue("SIN_MARCADORES", "GENERAL", "ERROR",
                             "No se encontraron marcadores {{...}} en Word."))
        rows.append(ResultRow(sheet="GENERAL", code="—", link="—", status="ERROR",
                              detail="El documento no tiene marcadores reconocidos."))
    for low, canonical in expected.items():
        if low not in linked:
            issues.append(_issue("HOJA_SIN_MARCADOR", canonical, "ADVERTENCIA",
                                 "La hoja Excel no tiene marcador correspondiente en Word."))
            code = base_code(report, period) + canonical
            rows.append(ResultRow(sheet=canonical, code=code, link=f"BCRPData/{code}",
                                  status="ADVERTENCIA", detail="Hoja Excel sin marcador Word."))
    return OfficeValidation(rows, issues, {
        "marcadores": len(markers),
        "enlaces_previstos": sum(r.status == "OK" for r in rows),
        "errores": sum(x.level == "ERROR" for x in issues),
        "advertencias": sum(x.level == "ADVERTENCIA" for x in issues),
    })
