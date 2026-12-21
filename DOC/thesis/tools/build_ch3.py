"""Build DOC/thesis/03-System-Analysis-and-Design.docx from the Markdown source.

Usage: python -I build_ch3.py [output.docx]
"""
from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path
import re
import sys

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt
from PIL import Image

WORK = Path(__file__).resolve().parent
SRC = WORK.parent / "03-System-Analysis-and-Design.md"
DST = SRC.with_suffix(".docx")
sys.path.insert(0, str(WORK))
import md2docx  # noqa: E402

BODY_W = 16
FIGURE_W, FIGURE_H = 15, 19.5
FIGURE_H_WITH_SPECIFICATION = 16


def prop(parent, name, value):
    el = parent.find(qn(f"w:{name}"))
    if el is None:
        el = OxmlElement(f"w:{name}")
        parent.append(el)
    el.set(qn("w:val"), str(value))
    return el


def run_format(rpr, size):
    fonts = rpr.get_or_add_rFonts()
    fonts.attrib.clear()
    for a in ("ascii", "hAnsi", "eastAsia", "cs"):
        fonts.set(qn(f"w:{a}"), "Times New Roman")
    for name, value in (("color", "000000"), ("spacing", 0), ("w", 100), ("position", 0),
                        ("sz", size * 2), ("szCs", size * 2), ("lang", "en-GB")):
        prop(rpr, name, value)


def para_format(p, size=13, table=False):
    f = p.paragraph_format
    f.line_spacing = 1.15 if table else 1.3
    f.space_after = Pt(2 if table else 6)
    if f.space_before is None:
        f.space_before = Pt(0)
    f.widow_control = True
    ppr = p._p.get_or_add_pPr()
    prop(ppr, "snapToGrid", 0)
    mark = ppr.find(qn("w:rPr"))
    if mark is None:
        mark = OxmlElement("w:rPr")
        ppr.append(mark)
    run_format(mark, size)
    for r in p.runs:
        run_format(r._r.get_or_add_rPr(), size)


def caption_style(doc, kind):
    name = f"Thesis {kind} Caption"
    if name not in doc.styles:
        st = doc.styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        st.base_style = doc.styles["Normal"]
    return doc.styles[name]


def text_of(el):
    return "".join(el.xpath(".//w:t/text()"))


def is_placeholder(tbl):
    return text_of(tbl._tbl).startswith(("[Diagram placeholder", "[Screenshot placeholder"))


def has_specification(figure_caption):
    if figure_caption is None or not re.match(r"^Figure 3\.\d+[a-z]?\.", text_of(figure_caption)):
        return False
    table_caption = figure_caption.getnext()
    return table_caption is not None and bool(re.match(r"^Table 3\.\d+\.", text_of(table_caption)))


def format_doc(doc):
    styles = {k: caption_style(doc, k) for k in ("Table", "Figure")}
    previous = None
    for p in list(doc.paragraphs):
        if p._p.xpath(".//wp:docPr"):
            para_format(p)
            p.paragraph_format.first_line_indent = Cm(0)
            p.paragraph_format.keep_with_next = True
            p.paragraph_format.line_spacing = 1.0
            if previous is not None and re.search(r"\bFigure 3\.\d+[a-z]?\b", previous.text):
                previous.paragraph_format.keep_with_next = True
            previous = None
            continue
        if not p.text.strip():
            if not p._p.xpath(".//w:sectPr"):
                p._p.getparent().remove(p._p)
            continue
        h = re.fullmatch(r"Heading ([1-4])", p.style.name)
        if h:
            lvl = int(h[1])
            para_format(p, {1: 16, 2: 14, 3: 13, 4: 13}[lvl])
            f = p.paragraph_format
            f.first_line_indent = Cm(0)
            f.space_before = Pt({1: 0, 2: 12, 3: 6, 4: 6}[lvl])
            f.keep_with_next = True
            if lvl == 2 and re.match(r"^3\.[2345] ", p.text):
                f.page_break_before = True
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER if lvl == 1 else WD_ALIGN_PARAGRAPH.LEFT
            for r in p.runs:
                r.bold = True
                r.italic = None
            continue
        para_format(p)
        cap = re.match(r"^(Table|Figure) 3\.\d+[a-z]?\.", p.text)
        if cap:
            p.style = styles[cap[1]]
            para_format(p)
            p.paragraph_format.first_line_indent = Cm(0)
            p.paragraph_format.keep_with_next = cap[1] == "Table" or has_specification(p._p)
            p.paragraph_format.keep_together = True
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        previous = p

    seps = [l for l in SRC.read_text(encoding="utf-8").splitlines() if re.fullmatch(r"\|(?:-+\|)+", l)]
    tables = [t for t in doc.tables if not is_placeholder(t)]
    assert len(seps) == len(tables), (len(seps), len(tables))
    for t, sep in zip(tables, seps):
        weights = [len(c) for c in sep.strip("|").split("|")]
        assert len(t.columns) == len(weights)
        widths = [Cm(BODY_W * w / sum(weights)) for w in weights]
        t.autofit = False
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        tw = t._tbl.tblPr.find(qn("w:tblW"))
        if tw is None:
            tw = OxmlElement("w:tblW")
            t._tbl.tblPr.append(tw)
        tw.set(qn("w:type"), "dxa")
        tw.set(qn("w:w"), str(Cm(BODY_W).twips))
        layout = OxmlElement("w:tblLayout")
        layout.set(qn("w:type"), "fixed")
        t._tbl.tblPr.append(layout)
        grid = t._tbl.tblGrid
        for gc, w in zip(grid.findall(qn("w:gridCol")), widths):
            gc.set(qn("w:w"), str(w.twips))
        table_caption = t._tbl.getprevious()
        specification = table_caption is not None and has_specification(table_caption.getprevious())
        keep_together = not specification and len(t.rows) <= 14
        for ri, row in enumerate(t.rows):
            prop(row._tr.get_or_add_trPr(), "cantSplit", 1)
            for cell, w in zip(row.cells, widths):
                cell.width = w
                for p in cell.paragraphs:
                    para_format(p, 11, table=True)
                    p.paragraph_format.first_line_indent = Cm(0)
                    p.paragraph_format.keep_with_next = ri < len(t.rows) - 1 and (ri == 0 or keep_together)
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if ri == 0 else WD_ALIGN_PARAGRAPH.LEFT
    # previous docx used fixed-height placeholders; keep them readable
    for t in doc.tables:
        if is_placeholder(t):
            t.alignment = WD_TABLE_ALIGNMENT.CENTER
            for p in t.rows[0].cells[0].paragraphs:
                para_format(p, 11, table=True)
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER


def size_images(doc):
    for p in doc.paragraphs:
        inl = p._p.xpath(".//wp:inline")
        if not inl:
            continue
        cap = p._p.getnext()
        blip = inl[0].xpath(".//a:blip")[0]
        part = doc.part.related_parts[blip.get(qn("r:embed"))]
        with Image.open(BytesIO(part.blob)) as im:
            w, h = im.size
        max_height = FIGURE_H_WITH_SPECIFICATION if has_specification(cap) else FIGURE_H
        width = min(FIGURE_W, max_height * w / h)
        height = width * h / w
        inl[0].extent.cx = int(Cm(width))
        inl[0].extent.cy = int(Cm(height))
        pic = inl[0].xpath(".//pic:spPr/a:xfrm/a:ext")
        if pic:
            pic[0].set("cx", str(int(Cm(width))))
            pic[0].set("cy", str(int(Cm(height))))
        inl[0].docPr.set("descr", text_of(cap))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", type=Path, default=DST)
    output = parser.parse_args().output
    draft = BytesIO()
    md2docx.convert(str(SRC), draft)
    draft.seek(0)
    doc = Document(draft)
    format_doc(doc)
    size_images(doc)
    prop(doc.settings.element, "updateFields", "true")
    missing = [text_of(t._tbl) for t in doc.tables if is_placeholder(t)]
    if missing:
        raise SystemExit("\n".join(missing))
    doc.save(output)
    d = Document(output)
    pics = len(d.inline_shapes)
    print(f"Written {output}: {pics} diagrams embedded, {len(d.tables)} tables")


if __name__ == "__main__":
    main()
