"""Sustituye los marcadores del DOCX por hipervínculos y los alinea con las imágenes."""
from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import os
import re
# import subprocess
# import sys
# import tempfile
from urllib.parse import urlsplit
from lxml import etree as ET

from .catalog import base_code
from .validation import MARKER, _office_zip
from .word_layout import align_link

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL = "http://schemas.openxmlformats.org/package/2006/relationships"
HYPERLINK_REL = f"{R}/hyperlink"
DEFAULT_BCRPDATA_URL = "https://estadisticas.bcrp.gob.pe/estadisticas/series/documentos/101/NE/{code}.xlsx"

class WordEngineError(ValueError):
    pass


def _q(ns: str, name: str) -> str:
    return f"{{{ns}}}{name}"


def _url_for(code: str) -> str:
    template = os.environ.get("NE_BCRPDATA_URL_TEMPLATE") or DEFAULT_BCRPDATA_URL
    if template.count("{code}") != 1:
        raise WordEngineError("La URL BCRPData configurada debe incluir {code} una sola vez")
    url = template.replace("{code}", code)
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
        raise WordEngineError("La URL BCRPData debe ser HTTPS válida")
    return url


def _text_run(text: str, template_run: ET._Element | None) -> ET._Element:
    run = ET.Element(_q(W, "r"))
    if template_run is not None:
        p = template_run.find(_q(W, "rPr"))
        if p is not None:
            run.append(deepcopy(p))
    node = ET.SubElement(run, _q(W, "t"))
    if text != text.strip():
        node.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
    node.text = text
    return run


def _link_element(label: str, rel_id: str) -> ET._Element:
    hyperlink = ET.Element(_q(W, "hyperlink"))
    hyperlink.set(_q(R, "id"), rel_id)
    hyperlink.set(_q(W, "history"), "1")
    run = ET.SubElement(hyperlink, _q(W, "r"))
    props = ET.SubElement(run, _q(W, "rPr"))
    ET.SubElement(props, _q(W, "b"), {_q(W, "val"): "0"})
    color = ET.SubElement(props, _q(W, "color"))
    color.set(_q(W, "val"), "0078B5")
    underline = ET.SubElement(props, _q(W, "u"))
    underline.set(_q(W, "val"), "single")
    t = ET.SubElement(run, _q(W, "t"))
    t.text = label
    return hyperlink


def _paragraph_nodes(p):
    return [t for t in p.iter(_q(W, "t")) if next(t.iterancestors(_q(W, "p"))) is p]


def _replace_marker(p, start, end, link):
    """Sustituye solo caracteres, conservando dibujos, bookmarks y formato."""
    nodes = _paragraph_nodes(p)
    cursor = 0
    first = None
    for node in nodes:
        value = node.text or ""
        stop = cursor + len(value)
        if start < stop and end > cursor:
            run = node.getparent()
            if run.tag != _q(W, "r") or run.getparent() is not p:
                raise WordEngineError(
                    "La etiqueta está dentro de un enlace o una revisión pendiente. "
                    "Acepta los cambios de esa etiqueta y escríbela como texto normal."
                )
            a, b = max(0, start - cursor), min(len(value), end - cursor)
            if first is None:
                first = (node, run, value[:a], value[b:])
                node.text = value[:a]
            else:
                node.text = value[:a] + value[b:]
            node.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        cursor = stop
    if first is None:
        raise WordEngineError("No se pudo localizar el texto de la etiqueta")
    node, run, prefix, suffix = first
    tail = ET.Element(_q(W, "r"), dict(run.attrib))
    props = run.find(_q(W, "rPr"))
    if props is not None:
        tail.append(deepcopy(props))
    if suffix:
        t = deepcopy(node)
        t.text = suffix
        t.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        tail.append(t)
    # Los elementos posteriores al punto de inserción siguen después del enlace.
    for child in list(run)[run.index(node) + 1:]:
        run.remove(child)
        tail.append(child)
    run.addnext(link)
    if any(child.tag != _q(W, "rPr") for child in tail):
        link.addnext(tail)


def generate_docx(source: Path, target: Path, report: str, period: str, allowed_sheets: list[str]) -> dict:
    """Reemplaza marcadores incluso si estaban repartidos entre varios w:r.

    Conserva los elementos no textuales incluso si comparten párrafo con la etiqueta.
    """
    expected = {x.casefold(): x for x in allowed_sheets}
    marker_rows = []
    changed = {}
    count = 0
    with _office_zip(source, "word/document.xml") as src:
        names = src.namelist()
        styles = {}
        if "word/styles.xml" in names:
            styles = {s.get(_q(W, "styleId")): s for s in ET.fromstring(src.read("word/styles.xml"))}
        parts = [n for n in names if n == "word/document.xml" or re.fullmatch(r"word/(?:header|footer)\d+\.xml", n)]
        for part in parts:
            root = ET.fromstring(src.read(part))
            relations_name = str(Path(part).parent / "_rels" / (Path(part).name + ".rels")).replace("\\", "/")
            if relations_name in names:
                rels_root = ET.fromstring(src.read(relations_name))
            else:
                rels_root = ET.Element(_q(REL, "Relationships"), nsmap={None: REL})
            used = {r.get("Id") for r in rels_root}
            seq = 1

            def new_rel() -> str:
                nonlocal seq
                while f"rId{seq}" in used:
                    seq += 1
                chosen = f"rId{seq}"
                used.add(chosen)
                seq += 1
                return chosen

            part_changed = 0
            for p in list(root.iter(_q(W, "p"))):
                # Solo texto del párrafo; no mezclar marcadores de subpárrafos.
                nodes = _paragraph_nodes(p)
                text = "".join(t.text or "" for t in nodes)
                matches = list(MARKER.finditer(text))
                if not matches:
                    continue
                replacements = []
                for m in matches:
                    raw = m.group(1).strip()
                    normalized = raw.casefold()
                    is_consolidated = normalized == "consolidado"
                    if not is_consolidated and normalized not in expected:
                        raise WordEngineError(f"Marcador sin Excel correspondiente: {{{{{raw}}}}}")
                    canonical = "consolidado" if is_consolidated else expected[normalized]
                    code = base_code(report, period) + ("" if is_consolidated else canonical)
                    url = _url_for(code)
                    rel_id = new_rel()
                    rel = ET.SubElement(rels_root, _q(REL, "Relationship"))
                    rel.set("Id", rel_id)
                    rel.set("Type", HYPERLINK_REL)
                    rel.set("Target", url)
                    rel.set("TargetMode", "External")
                    replacements.append((m.start(), m.end(), _link_element(f"BCRPData/{code}", rel_id)))
                    marker_rows.append({
                        "sheet": "CONSOLIDADO" if is_consolidated else canonical,
                        "code": code,
                        "link": f"BCRPData/{code}",
                        "status": "OK",
                        "detail": "Hipervínculo insertado en el documento Word.",
                    })
                    count += 1
                for start, end, link in reversed(replacements):
                    _replace_marker(p, start, end, link)
                if not MARKER.sub("", text).strip() and len(replacements) == 1:
                    link_p = p
                    if p.find(".//" + _q(W, "drawing")) is not None:
                        # Mantener imagen en su párrafo; colocar el enlace debajo.
                        link_p = ET.Element(_q(W, "p"))
                        props = p.find(_q(W, "pPr"))
                        if props is not None:
                            link_p.append(deepcopy(props))
                        p.addnext(link_p)
                        link_p.append(replacements[0][2])
                    align_link(link_p, root, styles)
                    # Quitar espacios/tabulaciones usados antes para ubicar la
                    # etiqueta: ahora la posición la determina la imagen.
                    for node in _paragraph_nodes(link_p):
                        if not node.text or not node.text.strip():
                            node.text = ""
                    for tab in link_p.findall(".//" + _q(W, "tab")):
                        tab.getparent().remove(tab)
                part_changed += 1
            if part_changed:
                changed[part] = ET.tostring(root, encoding="UTF-8", xml_declaration=True, standalone=True)
                changed[relations_name] = ET.tostring(rels_root, encoding="UTF-8", xml_declaration=True, standalone=True)
        if count == 0:
            raise WordEngineError("Word no contiene marcadores para procesar")
        target.parent.mkdir(parents=True, exist_ok=True)
        with ZipFile(target, "w") as dest:
            for info in src.infolist():
                data = changed.pop(info.filename, None)
                dest.writestr(info, src.read(info.filename) if data is None else data)
            for name, data in changed.items():
                dest.writestr(name, data, compress_type=ZIP_DEFLATED)
    with ZipFile(target) as verify:
        if verify.testzip():
            raise WordEngineError("El DOCX generado quedó dañado")
        document_xml = verify.read("word/document.xml")
        if MARKER.search("".join(ET.fromstring(document_xml).itertext())):
            raise WordEngineError("Aún quedan marcadores sin reemplazar en Word")
    return {"rows": marker_rows, "metrics": {"marcadores": count, "enlaces": count}}


# Conversión a PDF desactivada.
# def convert_to_pdf(docx: Path, output_pdf: Path) -> dict:
#     """Renderiza DOCX con Python y publica solo un PDF verificado.
#
#     El motor docx2pdf usa Microsoft Word. El temporal evita reutilizar un PDF
#     anterior o dejar una salida parcial cuando falla la conversión.
#     """
#     engine = os.environ.get("NE_PDF_ENGINE", "docx2pdf").strip().lower()
#     if engine not in {"word2pdf", "aspose", "docx2pdf"}:
#         raise WordEngineError("NE_PDF_ENGINE debe ser docx2pdf, word2pdf o aspose")
#     from pypdf import PdfReader
#
#     output_pdf.parent.mkdir(parents=True, exist_ok=True)
#     with tempfile.TemporaryDirectory(prefix=".ne-pdf-", dir=output_pdf.parent) as td:
#         generated = Path(td) / "document.pdf"
#         try:
#             # Aspose puede aceptar texto plano aun con extensión DOCX.
#             # Exigir el paquete Word antes de cargarlo en cualquier motor.
#             with _office_zip(docx, "word/document.xml"):
#                 pass
#             if engine == "docx2pdf":
#                 warnings, missing_fonts = _render_docx2pdf(docx, generated)
#             elif engine == "aspose":
#                 warnings, missing_fonts = _render_aspose(docx, generated)
#             else:
#                 from word2pdf import Converter
#                 # No guardar cachés de fuentes fuera del directorio de trabajo.
#                 result = Converter(font_cache=False).convert(str(docx), str(generated))
#                 warnings = [str(item) for item in result.warnings]
#                 missing_fonts = [str(item) for item in result.missing_fonts]
#             with generated.open("rb") as stream:
#                 if stream.read(5) != b"%PDF-":
#                     raise WordEngineError("El conversor no produjo un PDF válido")
#             with generated.open("rb") as stream:
#                 reader = PdfReader(stream)
#                 if not reader.pages:
#                     raise WordEngineError("El conversor produjo un PDF sin páginas")
#                 page_count = len(reader.pages)
#             generated.replace(output_pdf)
#         except WordEngineError:
#             raise
#         except Exception as exc:
#             raise WordEngineError(f"Falló la conversión DOCX→PDF con Python: {exc}") from exc
#     return {
#         "pdf_bytes": output_pdf.stat().st_size,
#         "paginas_pdf": page_count,
#         "engine": engine,
#         "warnings": warnings,
#         "missing_fonts": missing_fonts,
#     }
#
#
# def _render_docx2pdf(docx: Path, output_pdf: Path) -> tuple[list[str], list[str]]:
#     if sys.platform != "win32":
#         raise WordEngineError(
#             "La integración docx2pdf requiere un backend Windows con Microsoft Word instalado."
#         )
#     worker = Path(__file__).with_name("word_pdf_worker.py")
#     try:
#         completed = subprocess.run(
#             [sys.executable, str(worker), str(docx.resolve()), str(output_pdf.resolve())],
#             capture_output=True, text=True, encoding="utf-8", errors="replace",
#             timeout=120, creationflags=subprocess.CREATE_NO_WINDOW,
#         )
#     except subprocess.TimeoutExpired as exc:
#         raise WordEngineError("Microsoft Word no terminó la conversión en 120 segundos") from exc
#     if completed.returncode:
#         detail = (completed.stderr or completed.stdout).strip()[-1500:]
#         raise WordEngineError(
#             "docx2pdf no pudo convertir el documento. Comprueba que Microsoft Word "
#             "esté instalado y configurado para la cuenta que ejecuta el backend. " + detail
#         )
#     return [], []
#
#
# def _render_aspose(docx: Path, output_pdf: Path) -> tuple[list[str], list[str]]:
#     """Evaluación explícita: conserva marca de agua y restricciones del proveedor."""
#     try:
#         import aspose.words as aw
#     except ImportError as exc:
#         raise WordEngineError(
#             "Aspose.Words requiere Python 3.12/3.13 y requirements-aspose.txt. "
#             "Usa el entorno .venv-aspose para esta prueba."
#         ) from exc
#
#     warnings = [
#         "PRUEBA ASPOSE SIN LICENCIA: el PDF incluye marca de agua de evaluación "
#         "y puede quedar truncado por el límite de tamaño. No es una entrega definitiva."
#     ]
#
#     class WarningCollector(aw.IWarningCallback):
#         def warning(self, info):
#             warnings.append(info.description)
#
#     collector = WarningCollector()
#     load_options = aw.loading.LoadOptions()
#     load_options.load_format = aw.LoadFormat.DOCX
#     load_options.warning_callback = collector
#     document = aw.Document(str(docx), load_options)
#     document.warning_callback = collector
#     options = aw.saving.PdfSaveOptions()
#     # Mantener los resultados de campos guardados en Word (índices/referencias).
#     options.update_fields = False
#     document.save(str(output_pdf), options)
#     return list(dict.fromkeys(warnings)), []
