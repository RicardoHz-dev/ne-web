"""Posición del borde de imágenes OOXML, en twips relativos al área de texto."""
import re

from lxml import etree as ET

W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
NS = {"w": W, "wp": WP}
CAPTION_LABEL = re.compile(
    r"^(?:gr[aá]fic[oa]|figura|cuadro|tabla|ilustraci[oó]n)\s+\d+\s*(?:[.:–—-]|$)", re.I
)


def q(name):
    return f"{{{W}}}{name}"


def _cell_width(cell, paragraph_area):
    """Obtiene el ancho efectivo de la celda, usando la cuadrícula si hace falta."""
    tc_width = cell.find("w:tcPr/w:tcW", NS)
    if tc_width is not None:
        value = int(tc_width.get(q("w"), "0"))
        kind = tc_width.get(q("type"), "dxa")
        if kind == "dxa" and value > 0:
            return value
        if kind == "pct" and value > 0:
            return round(paragraph_area * value / 5000)

    row = cell.getparent()
    table = next(cell.iterancestors(q("tbl")), None)
    grid = table.find("w:tblGrid", NS) if table is not None else None
    if row is None or grid is None:
        return paragraph_area
    widths = [int(col.get(q("w"), "0")) for col in grid.findall("w:gridCol", NS)]
    cells = row.findall("w:tc", NS)
    try:
        cell_index = cells.index(cell)
    except ValueError:
        return paragraph_area
    grid_index = 0
    for item in cells[:cell_index]:
        item_span = item.find("w:tcPr/w:gridSpan", NS)
        grid_index += int(item_span.get(q("val"), "1")) if item_span is not None else 1
    span_node = cell.find("w:tcPr/w:gridSpan", NS)
    span = int(span_node.get(q("val"), "1")) if span_node is not None else 1
    actual = sum(widths[grid_index:grid_index + span])
    return actual if actual > 0 else paragraph_area


def _cell_margins(cell, styles):
    """Devuelve márgenes laterales de celda en twips, con los valores de Word."""
    cell_margins = cell.find("w:tcPr/w:tcMar", NS)
    table = next(cell.iterancestors(q("tbl")), None)
    table_margins = table.find("w:tblPr/w:tblCellMar", NS) if table is not None else None
    style_margins = []
    style_id = table.find("w:tblPr/w:tblStyle", NS).get(q("val")) \
        if table is not None and table.find("w:tblPr/w:tblStyle", NS) is not None else None
    chain = []
    seen = set()
    while style_id and style_id not in seen and style_id in styles:
        seen.add(style_id)
        style = styles[style_id]
        chain.append(style)
        based_on = style.find(q("basedOn"))
        style_id = based_on.get(q("val")) if based_on is not None else None
    style_margins.extend(
        style.find("w:tblPr/w:tblCellMar", NS) for style in reversed(chain)
        if style.find("w:tblPr/w:tblCellMar", NS) is not None
    )
    default_style = next((style for style in styles.values()
                          if style.get(q("type")) == "table" and style.get(q("default")) == "1"), None)
    if default_style is not None:
        default_margins = default_style.find("w:tblPr/w:tblCellMar", NS)
        if default_margins is not None:
            style_margins.insert(0, default_margins)

    def side(name, logical):
        for margins in (cell_margins, table_margins, *reversed(style_margins)):
            if margins is None:
                continue
            item = margins.find(f"w:{name}", NS)
            if item is None:
                item = margins.find(f"w:{logical}", NS)
            if item is not None:
                return int(item.get(q("w"), "108"))
        return 108

    return side("left", "start"), side("right", "end")


def properties(p, styles):
    result = {}
    direct = p.find(q("pPr"))
    style = direct.find(q("pStyle")) if direct is not None else None
    style_id = style.get(q("val")) if style is not None else None
    chain = []
    seen = set()
    while style_id and style_id not in seen and style_id in styles:
        seen.add(style_id)
        element = styles[style_id]
        chain.append(element.find(q("pPr")))
        base = element.find(q("basedOn"))
        style_id = base.get(q("val")) if base is not None else None
    for props in [*reversed(chain), direct]:
        if props is None:
            continue
        for child in props:
            result.setdefault(ET.QName(child).localname, {}).update(
                {ET.QName(k).localname: v for k, v in child.attrib.items()}
            )
    return result


def image_left(p, root, styles):
    """Retorna el inicio de la imagen, o None si no hay geometría compatible."""
    drawings = p.xpath(".//wp:inline | .//wp:anchor", namespaces=NS)
    if not drawings:
        return None
    # La sección aplicable termina en el siguiente sectPr del cuerpo.
    sections = root.findall(".//w:sectPr", NS)
    following = p.xpath("following::w:sectPr", namespaces=NS)
    section = following[0] if following else sections[-1] if sections else None
    size = section.find(q("pgSz")) if section is not None else None
    margins = section.find(q("pgMar")) if section is not None else None
    page_width = int(size.get(q("w"), "12240")) if size is not None else 12240
    margin_left = int(margins.get(q("left"), "1440")) if margins is not None else 1440
    margin_right = int(margins.get(q("right"), "1440")) if margins is not None else 1440
    area = page_width - margin_left - margin_right
    cell = next(p.iterancestors(q("tc")), None)
    if cell is not None:
        cell_width = _cell_width(cell, area)
        cell_left, cell_right = _cell_margins(cell, styles)
        area = max(0, cell_width - cell_left - cell_right)
    props = properties(p, styles)
    indent = props.get("ind", {})
    left = int(indent.get("start", indent.get("left", "0")))
    right = int(indent.get("end", indent.get("right", "0")))
    first_line_left = left + int(indent.get("firstLine", "0")) - int(indent.get("hanging", "0"))
    align = props.get("jc", {}).get("val", "left")
    positions = []
    for drawing in drawings:
        extent = drawing.find(f"{{{WP}}}extent")
        if extent is None:
            continue
        width = int(extent.get("cx", "0")) / 635
        if drawing.tag == f"{{{WP}}}anchor":
            position = drawing.find(f"{{{WP}}}positionH")
            if position is None:
                continue
            relative = position.get("relativeFrom")
            offset = position.find(f"{{{WP}}}posOffset")
            anchor_align = position.find(f"{{{WP}}}align")
            if relative == "page":
                base, available = -margin_left, page_width
            elif relative in {"margin", "column"}:
                base, available = 0, area
            elif relative in {"paragraph", "character"}:
                base, available = left, area - left - right
            else:
                continue
            if offset is not None:
                positions.append(round(base + int(offset.text or "0") / 635))
            else:
                alignment = anchor_align.text if anchor_align is not None else "left"
                positions.append(round(base + ((available - width) / 2 if alignment == "center"
                                                else available - width if alignment == "right" else 0)))
            continue
        if align == "center":
            positions.append(round(first_line_left + (area - first_line_left - right - width) / 2))
        elif align in {"right", "end"}:
            positions.append(round(area - right - width))
        else:
            positions.append(first_line_left)
    if not positions:
        return None
    return min(positions)


def align_link(p, root, styles):
    """Busca la imagen anterior sin cruzar texto ajeno al gráfico."""
    image_p = p
    if not p.xpath(".//wp:inline | .//wp:anchor", namespaces=NS):
        for sibling in p.itersiblings(preceding=True):
            if sibling.tag != q("p"):
                break
            if sibling.xpath(".//wp:inline | .//wp:anchor", namespaces=NS):
                image_p = sibling
                break
            links = sibling.findall(".//" + q("hyperlink"))
            outside_text = [
                node.text or "" for node in sibling.iter(q("t"))
                if not any(parent.tag == q("hyperlink") for parent in node.iterancestors())
            ]
            text = "".join(outside_text).strip()
            if not text:
                continue
            style = sibling.find("w:pPr/w:pStyle", NS)
            style_id = style.get(q("val"), "").casefold() if style is not None else ""
            if not links and (CAPTION_LABEL.match(text) or style_id in {"caption", "leyenda", "descripción", "descripcin"}):
                continue
            break
    left = image_left(image_p, root, styles)
    if left is None:
        return
    props = p.find(q("pPr"))
    if props is None:
        props = ET.Element(q("pPr"))
        p.insert(0, props)
    for tag in ("ind", "jc", "tabs"):
        for node in props.findall(q(tag)):
            props.remove(node)
    indent = ET.Element(q("ind"), {q("left"): str(left), q("right"): "0", q("firstLine"): "0"})
    alignment = ET.Element(q("jc"), {q("val"): "left"})
    later = {q(tag) for tag in ("textDirection", "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr", "sectPr", "pPrChange")}
    alignment_index = next((i for i, node in enumerate(props) if node.tag in later), len(props))
    props.insert(alignment_index, alignment)
    after_indent = later | {q(tag) for tag in ("contextualSpacing", "mirrorIndents", "suppressOverlap", "jc")}
    indent_index = next(i for i, node in enumerate(props) if node.tag in after_indent)
    props.insert(indent_index, indent)
