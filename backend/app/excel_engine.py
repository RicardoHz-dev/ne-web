"""Generación de libros XLSX desde sus partes Office Open XML.

Preserva las partes alcanzables del paquete (estilos, dibujos, gráficos,
etc.) sin automatizar Microsoft Excel. Los libros especiales deben comprobarse
antes del despliegue, aunque los casos PBI se hayan probado correctamente.
"""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from zipfile import ZipFile
from lxml import etree as ET
import hashlib
import posixpath
import re

from .catalog import base_code
from .validation import validate_excel, XL_NS, OFFICE_REL_NS, PACKAGE_REL_NS

MAIN = f"{{{XL_NS}}}"
REL = f"{{{PACKAGE_REL_NS}}}"
RID = f"{{{OFFICE_REL_NS}}}id"
CT_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
EXCEL_OUTPUT_MODE = "values_from_individuals"

class ExcelEngineError(ValueError):
    pass

@dataclass(frozen=True)
class SheetInfo:
    name: str
    index: int
    relation_id: str
    part: str


def _serialize(root: ET._Element) -> bytes:
    return ET.tostring(root, encoding="UTF-8", xml_declaration=True, standalone=True)


def _resolve(source: str, target: str) -> str:
    # La resolución se hace relativa al origen de la relación, nunca a _rels.
    if target.startswith("/"):
        path = target.lstrip("/")
    else:
        path = posixpath.normpath(posixpath.join(posixpath.dirname(source), target))
    if path.startswith("../") or path == "..":
        raise ExcelEngineError("Ruta de relación fuera del paquete Office")
    return path


def _rels_path(source: str) -> str:
    if not source:
        return "_rels/.rels"
    return posixpath.join(posixpath.dirname(source), "_rels", posixpath.basename(source) + ".rels")


def _list_sheets(z: ZipFile) -> list[SheetInfo]:
    root = ET.fromstring(z.read("xl/workbook.xml"))
    rel_root = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    relationships = {
        n.get("Id"): _resolve("xl/workbook.xml", n.get("Target", ""))
        for n in rel_root.findall(f"{REL}Relationship")
        if n.get("Type", "").endswith("/worksheet")
    }
    sheets = []
    for i, s in enumerate(root.findall(f"{MAIN}sheets/{MAIN}sheet")):
        if s.get("state", "visible") != "visible" or s.get("name", "").casefold() == "lista":
            continue
        rel_id = s.get(RID)
        part = relationships.get(rel_id)
        if not part or part not in z.namelist():
            raise ExcelEngineError(f"No se encontró la parte XML de la hoja {s.get('name')}")
        sheets.append(SheetInfo(s.get("name"), i, rel_id, part))
    return sheets


def verify_excel_values(book: ZipFile, filename: str) -> None:
    """Comprueba las celdas de las hojas de un libro de salida."""
    for sheet in _list_sheets(book):
        root = ET.fromstring(book.read(sheet.part))
        formula = root.find(f"{MAIN}sheetData/{MAIN}row/{MAIN}c/{MAIN}f")
        if formula is not None:
            cell = formula.getparent().get("r", "")
            raise ExcelEngineError(
                f"{filename} todavía contiene una fórmula en {sheet.name}!{cell}"
            )


def _modify_workbook(original: bytes, selected: list[SheetInfo], rename: str | None) -> bytes:
    root = ET.fromstring(original)
    sheet_parent = root.find(f"{MAIN}sheets")
    if sheet_parent is None:
        raise ExcelEngineError("Libro sin catálogo de hojas")
    keep = {s.relation_id for s in selected}
    for sheet in list(sheet_parent):
        if sheet.get(RID) not in keep:
            sheet_parent.remove(sheet)
    if rename:
        sheet_parent[0].set("name", rename)
    previous_to_new = {sheet.index: i for i, sheet in enumerate(selected)}
    defined = root.find(f"{MAIN}definedNames")
    if defined is not None:
        for entry in list(defined):
            local_id = entry.get("localSheetId")
            if local_id is not None:
                idx = int(local_id)
                if idx not in previous_to_new:
                    defined.remove(entry)
                else:
                    entry.set("localSheetId", str(previous_to_new[idx]))
    for view in root.findall(f"{MAIN}bookViews/{MAIN}workbookView"):
        if view.get("activeTab") is not None:
            view.set("activeTab", "0")
        if view.get("firstSheet") is not None:
            view.set("firstSheet", "0")
    calc = root.find(f"{MAIN}calcPr")
    if calc is not None:
        calc.set("fullCalcOnLoad", "1")
    return _serialize(root)


def _prepare_individual_sheet(xml: bytes, sheet_name: str) -> bytes:
    root = ET.fromstring(xml)
    for cell in root.iterfind(f"{MAIN}sheetData/{MAIN}row/{MAIN}c"):
        address = cell.get("r", "")
        if address.upper() in {"A1", "A2"}:
            for child in list(cell):
                if child.tag in {f"{MAIN}v", f"{MAIN}f", f"{MAIN}is"}:
                    cell.remove(child)
            cell.attrib.pop("t", None)
            continue

        formula = cell.find(f"{MAIN}f")
        if formula is None:
            continue
        value = cell.find(f"{MAIN}v")
        is_text = cell.get("t") == "str"
        if value is None or (not is_text and not value.text):
            raise ExcelEngineError(
                f"La fórmula en {sheet_name}!{address} no tiene un resultado guardado. "
                "Recalcula y guarda el libro en Excel antes de volver a cargarlo."
            )
        cell.remove(formula)
        if is_text:
            # OOXML usa «str» para el resultado de una fórmula y «inlineStr»
            # para almacenar el mismo texto como valor fijo.
            cell.set("t", "inlineStr")
            inline = ET.Element(f"{MAIN}is")
            text = ET.SubElement(inline, f"{MAIN}t")
            text.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
            text.text = value.text or ""
            cell.replace(value, inline)
    return _serialize(root)


def _rename_self_references(xml: bytes, old: str, new: str) -> bytes:
    if old == new or not old:
        return xml
    root = ET.fromstring(xml)
    # Fórmulas almacenadas en gráficas, hojas, nombres, validaciones.
    formula_tags = {"f", "formula", "formula1", "formula2", "definedName"}
    oldquoted = "'" + old.replace("'", "''") + "'!"
    newquoted = "'" + new.replace("'", "''") + "'!"
    plain = re.compile(r"(?<![\w.\]])" + re.escape(old) + r"!")
    changed = False
    for el in root.iter():
        if el.tag.rpartition("}")[2] not in formula_tags or not el.text:
            continue
        newtext = el.text.replace(oldquoted, newquoted)
        newtext = plain.sub(newquoted, newtext)
        if newtext != el.text:
            el.text = newtext
            changed = True
    return _serialize(root) if changed else xml


def _sheet_from_individual(original: bytes, individual: Path, sheet: SheetInfo) -> bytes:
    root = ET.fromstring(original)
    with ZipFile(individual) as book:
        individual_root = ET.fromstring(book.read(sheet.part))
    original_data = root.find(f"{MAIN}sheetData")
    individual_data = individual_root.find(f"{MAIN}sheetData")
    if original_data is None and individual_data is None:
        return original
    if original_data is None or individual_data is None:
        raise ExcelEngineError(f"No coinciden los datos de la hoja {sheet.name} con su libro individual")
    root.replace(original_data, individual_data)
    return _serialize(root)


def _package_subset(
    input_path: Path,
    output_path: Path,
    selected: list[SheetInfo],
    *,
    rename: str | None = None,
    individual_books: dict[str, Path] | None = None,
) -> None:
    """Copia solo las partes OOXML alcanzables desde las relaciones principales.

    El consolidado usa las celdas de los libros individuales y conserva los
    metadatos del original, como estilos compartidos y referencias de gráficos.
    """
    with ZipFile(input_path) as src:
        raw = set(src.namelist())
        if not selected:
            raise ExcelEngineError("No hay hojas para crear la salida")
        permitted = {s.part for s in selected}
        relationship_rewrites: dict[str, bytes] = {}
        visited: set[str] = {"[Content_Types].xml"}
        queue = [""]
        seen_sources: set[str] = set()
        while queue:
            source = queue.pop()
            if source in seen_sources:
                continue
            seen_sources.add(source)
            if source:
                if source not in raw:
                    raise ExcelEngineError(f"Relación interna sin contenido: {source}")
                visited.add(source)
            rp = _rels_path(source)
            if rp not in raw:
                continue
            root = ET.fromstring(src.read(rp))
            modified = False
            for rel in list(root.findall(f"{REL}Relationship")):
                rtype = rel.get("Type", "")
                if source == "xl/workbook.xml" and (rtype.endswith("/worksheet") or rtype.endswith("/calcChain")):
                    target = _resolve(source, rel.get("Target", ""))
                    if rtype.endswith("/calcChain") or target not in permitted:
                        root.remove(rel)
                        modified = True
                        continue
                if rel.get("TargetMode", "").lower() == "external":
                    continue
                target = _resolve(source, rel.get("Target", ""))
                if target not in raw:
                    raise ExcelEngineError(f"La relación {source} -> {target} no existe")
                queue.append(target)
            visited.add(rp)
            if modified:
                relationship_rewrites[rp] = _serialize(root)
        # No dependemos de que sharedStrings o estilos se puedan reconstruir.
        workbook_rewrite = _modify_workbook(src.read("xl/workbook.xml"), selected, rename)
        xml_overrides: dict[str, bytes] = {"xl/workbook.xml": workbook_rewrite}
        for sheet in selected:
            original_sheet = src.read(sheet.part)
            xml_overrides[sheet.part] = (
                _prepare_individual_sheet(original_sheet, sheet.name)
                if individual_books is None
                else _sheet_from_individual(original_sheet, individual_books[sheet.part], sheet)
            )
        if rename:
            old = selected[0].name
            for part in visited:
                if part.endswith(".xml") and part not in relationship_rewrites:
                    candidate = xml_overrides.get(part) or src.read(part)
                    if (part.startswith("xl/charts/") or part.startswith("xl/worksheets/")
                            or part == "xl/workbook.xml" or part.startswith("xl/tables/")):
                        xml_overrides[part] = _rename_self_references(candidate, old, rename)
        types = ET.fromstring(src.read("[Content_Types].xml"))
        for override in list(types.findall(f"{{{CT_NS}}}Override")):
            part = override.get("PartName", "").lstrip("/")
            if part not in visited:
                types.remove(override)
        xml_overrides["[Content_Types].xml"] = _serialize(types)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(output_path, "w") as dst:
            for inf in src.infolist():
                if inf.filename not in visited or inf.is_dir():
                    continue
                data = (relationship_rewrites.get(inf.filename)
                        or xml_overrides.get(inf.filename)
                        or src.read(inf.filename))
                dst.writestr(inf, data)
    with ZipFile(output_path) as check:
        if check.testzip() is not None:
            raise ExcelEngineError("Archivo Excel de salida con integridad ZIP incorrecta")
        verify_excel_values(check, output_path.name)
        # Confirmar que las relaciones locales no queden apuntando a partes ausentes.
        names = set(check.namelist())
        for path in names:
            if not path.endswith(".rels"):
                continue
            # Reconstruir la parte origen desde la ubicación del .rels.
            folder, name = posixpath.split(path)
            base = posixpath.dirname(folder)
            source = "" if path == "_rels/.rels" else posixpath.join(base, name[:-5])
            root = ET.fromstring(check.read(path))
            for rel in root.findall(f"{REL}Relationship"):
                if rel.get("TargetMode", "").lower() == "external":
                    continue
                target = _resolve(source, rel.get("Target", ""))
                if target not in names:
                    raise ExcelEngineError(f"Referencia huérfana en el resultado: {path} -> {target}")


def _digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for part in iter(lambda: f.read(1024 * 1024), b""):
            h.update(part)
    return h.hexdigest()


def generate_excel_documents(input_path: Path, output_dir: Path, report: str, period: str) -> dict:
    """Genera libros independientes y consolidado con verificación OOXML.

    Debe ejecutarse sobre una carpeta nueva/temporal, para no mezclar salidas.
    """
    result = validate_excel(input_path, report, period)
    if not result.valid:
        raise ExcelEngineError("El archivo no superó la validación estructural")
    with ZipFile(input_path) as src:
        sheets = _list_sheets(src)
    code = base_code(report, period)
    output_dir.mkdir(parents=True, exist_ok=True)
    files: list[dict] = []
    individual_books: dict[str, Path] = {}
    for sheet in sheets:
        filename = f"{code}{sheet.name}.xlsx"
        dest = output_dir / filename
        _package_subset(input_path, dest, [sheet], rename=f"{code}{sheet.name}")
        # validate_excel exige nombres C1/G1 en la entrada. Los libros
        # individuales llevan el código completo según la macro, por lo que
        # comprobamos directamente la declaración de la hoja resultante.
        with ZipFile(dest) as z:
            root = ET.fromstring(z.read("xl/workbook.xml"))
            names = [n.get("name") for n in root.findall(f"{MAIN}sheets/{MAIN}sheet")]
            if names != [f"{code}{sheet.name}"]:
                raise ExcelEngineError(f"El libro individual {filename} no conserva su hoja")
        individual_books[sheet.part] = dest
        files.append({"name": filename, "sheet": sheet.name, "bytes": dest.stat().st_size, "sha256": _digest(dest)})
    consolidated = output_dir / f"{code}.xlsx"
    _package_subset(input_path, consolidated, sheets, individual_books=individual_books)
    counts = validate_excel(consolidated, report, period)
    if not counts.valid or counts.metrics["hojas"] != len(sheets):
        raise ExcelEngineError("El libro consolidado no coincide con las hojas esperadas")
    files.append({"name": consolidated.name, "sheet": "consolidado", "bytes": consolidated.stat().st_size, "sha256": _digest(consolidated)})
    manifest = {
        "report": report, "period": period, "code_base": code,
        "metrics": {**result.metrics, "archivos_excel": len(files)},
        "files": files,
        "engine": "OOXML",
        "message": "Se generaron los libros Excel individuales y el consolidado.",
    }
    return manifest
