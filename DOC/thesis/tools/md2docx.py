"""Convert a thesis chapter in Markdown into a .docx following THESIS-OUTLINE formatting.

Usage: python -I md2docx.py <input.md> <output.docx>
Formatting: A4, margins L3/R2/T2/B2 cm, Times New Roman 13 pt, line spacing Multiple 1.3,
space after 6 pt, justified body with 1 cm first-line indent, centred captions.
Images: embedded if the referenced PNG exists next to the .md, otherwise a bordered placeholder.
"""
import os
import re
import sys

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

FONT = "Times New Roman"
LINE = 1.3
AFTER = Pt(6)


def set_font(style_or_run_font, size=None, bold=None, italic=None):
    f = style_or_run_font
    f.name = FONT
    if size is not None:
        f.size = Pt(size)
    if bold is not None:
        f.bold = bold
    if italic is not None:
        f.italic = italic
    f.color.rgb = RGBColor(0, 0, 0)


def east_asia(element_rpr_owner):
    rpr = element_rpr_owner.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.append(fonts)
    for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        fonts.set(qn(a), FONT)


def setup(doc):
    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin, sec.right_margin = Cm(3), Cm(2)
    sec.top_margin, sec.bottom_margin = Cm(2), Cm(2)
    st = doc.styles
    normal = st["Normal"]
    set_font(normal.font, 13)
    east_asia(normal.element)
    pf = normal.paragraph_format
    pf.line_spacing = LINE
    pf.space_after = AFTER
    pf.space_before = Pt(0)
    for name, size, before in (("Heading 1", 16, 0), ("Heading 2", 14, 12), ("Heading 3", 13, 6), ("Heading 4", 13, 6)):
        h = st[name]
        set_font(h.font, size, True, name == "Heading 4")
        east_asia(h.element)
        h.paragraph_format.line_spacing = LINE
        h.paragraph_format.space_after = AFTER
        h.paragraph_format.space_before = Pt(before)
        h.paragraph_format.keep_with_next = True
    st["Heading 1"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for name in ("List Bullet", "List Number"):
        s = st[name]
        set_font(s.font, 13)
        s.paragraph_format.line_spacing = LINE
        s.paragraph_format.space_after = AFTER
    # page numbers in footer
    p = sec.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    for tag, text in (("begin", None), (None, "PAGE"), ("end", None)):
        if tag:
            fc = OxmlElement("w:fldChar")
            fc.set(qn("w:fldCharType"), tag)
            run._r.append(fc)
        else:
            it = OxmlElement("w:instrText")
            it.set(qn("xml:space"), "preserve")
            it.text = text
            run._r.append(it)


TOKEN = re.compile(r"(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`)")


def add_inline(par, text, size=None, bold=False, italic=False):
    text = text.replace("\\|", "|")
    for part in TOKEN.split(text):
        if not part:
            continue
        b, i, code = bold, italic, False
        if part.startswith("**") and part.endswith("**") and len(part) > 4:
            part, b = part[2:-2], True
            # nested italic/code inside bold
            sub = TOKEN.split(part)
            if len(sub) > 1:
                for s in sub:
                    if s:
                        add_inline(par, s, size, True, italic)
                continue
        elif part.startswith("`") and part.endswith("`") and len(part) > 2:
            part, code = part[1:-1], True
        elif part.startswith("*") and part.endswith("*") and len(part) > 2:
            part, i = part[1:-1], True
        r = par.add_run(part)
        r.font.name = FONT
        east_asia(r._r)
        if size:
            r.font.size = Pt(size)
        r.bold = b or None
        r.italic = i or None
        if code:
            # keep TNR for uniform look; mark code identifiers by no extra styling (thesis style)
            pass


def body_par(doc, text, indent=True, align=WD_ALIGN_PARAGRAPH.JUSTIFY):
    p = doc.add_paragraph()
    p.alignment = align
    if indent:
        p.paragraph_format.first_line_indent = Cm(1)
    add_inline(p, text)
    return p


def caption(doc, text):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = text.startswith("**Table")
    add_inline(p, text)
    return p


def set_cell_border(cell):
    tcPr = cell._tc.get_or_add_tcPr()
    borders = OxmlElement("w:tcBorders")
    for edge in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), "8")
        el.set(qn("w:color"), "000000")
        borders.append(el)
    tcPr.append(borders)


def shade(cell, fill="D9D9D9"):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    tcPr.append(shd)


def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    el = OxmlElement("w:tblHeader")
    el.set(qn("w:val"), "true")
    trPr.append(el)


def split_row(line):
    line = line.strip()
    if line.startswith("|"):
        line = line[1:]
    if line.endswith("|"):
        line = line[:-1]
    cells, cur, i = [], "", 0
    while i < len(line):
        ch = line[i]
        if ch == "\\" and i + 1 < len(line) and line[i + 1] == "|":
            cur += "|"
            i += 2
            continue
        if ch == "|":
            cells.append(cur.strip())
            cur = ""
        else:
            cur += ch
        i += 1
    cells.append(cur.strip())
    return cells


def add_table(doc, rows):
    header = split_row(rows[0])
    body = [split_row(r) for r in rows[2:]]
    n = len(header)
    t = doc.add_table(rows=1 + len(body), cols=n)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for ri, cells in enumerate([header] + body):
        row = t.rows[ri]
        if ri == 0:
            repeat_header(row)
        for ci in range(n):
            text = cells[ci] if ci < len(cells) else ""
            cell = row.cells[ci]
            set_cell_border(cell)
            if ri == 0:
                shade(cell)
            parts = re.split(r"<br\s*/?>", text)
            first = cell.paragraphs[0]
            for k, part in enumerate(parts):
                p = first if k == 0 else cell.add_paragraph()
                p.paragraph_format.line_spacing = 1.15
                p.paragraph_format.space_after = Pt(2)
                p.paragraph_format.first_line_indent = None
                if ri == 0:
                    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                add_inline(p, part, size=11, bold=(ri == 0))
    # spacer after table
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(0)


def add_image(doc, alt, path, md_dir):
    full = os.path.normpath(os.path.join(md_dir, path))
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    if os.path.exists(full):
        p.add_run().add_picture(full, width=Cm(15))
        return
    name = os.path.splitext(os.path.basename(path))[0]
    if path.startswith("screenshots/"):
        hint = f"[Screenshot placeholder – insert {os.path.basename(path)}]"
    else:
        hint = f"[Diagram placeholder – render PlantUML block '{name}' in diagrams/ch3/]"
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    c = t.rows[0].cells[0]
    set_cell_border(c)
    c.width = Cm(15)
    cp = c.paragraphs[0]
    cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cp.paragraph_format.space_before = Pt(30)
    cp.paragraph_format.space_after = Pt(30)
    add_inline(cp, hint, size=11, italic=True)
    p._p.getparent().remove(p._p)


IMG = re.compile(r"^!\[([^\]]*)\]\(([^)]+)\)\s*$")
EQ = re.compile(r"\(3\.\d+\)\s*$")


def convert(src, dst):
    md_dir = os.path.dirname(os.path.abspath(src))
    with open(src, encoding="utf-8") as fh:
        lines = fh.read().splitlines()
    doc = Document()
    setup(doc)
    i, para = 0, []

    def flush():
        if para:
            body_par(doc, " ".join(s.strip() for s in para))
            para.clear()

    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            flush()
            i += 1
            continue
        m = re.match(r"^(#{1,4})\s+(.*)$", s)
        if m:
            flush()
            level = len(m.group(1))
            h = doc.add_heading(level=level)
            add_inline(h, m.group(2))
            i += 1
            continue
        if s.startswith("|") and i + 1 < len(lines) and re.match(r"^\|?\s*:?-{3,}", lines[i + 1].strip()):
            flush()
            rows = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                rows.append(lines[i])
                i += 1
            add_table(doc, rows)
            continue
        m = IMG.match(s)
        if m:
            flush()
            add_image(doc, m.group(1), m.group(2), md_dir)
            i += 1
            continue
        if re.match(r"^\*\*(Figure|Table) \d+\.\d+[a-z]?\.\*\*", s):
            flush()
            caption(doc, s)
            i += 1
            continue
        m = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", line)
        if m and not s.startswith("**"):
            flush()
            numbered = m.group(2)[0].isdigit()
            text = m.group(3)
            i += 1
            while i < len(lines) and lines[i].startswith("   ") and lines[i].strip() and not re.match(r"^\s*([-*]|\d+\.)\s", lines[i]):
                text += " " + lines[i].strip()
                i += 1
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
            pf = p.paragraph_format
            pf.left_indent = Cm(1.6 if m.group(1) else 1.0)
            pf.first_line_indent = Cm(-0.6)
            marker = (m.group(2) + " ") if numbered else "– "
            r = p.add_run(marker)
            r.font.name = FONT
            add_inline(p, text)
            continue
        if EQ.search(s):
            flush()
            p = doc.add_paragraph()
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            add_inline(p, re.sub(r"\s{2,}", "\u2003\u2003\u2003", s))
            i += 1
            continue
        if s == "---":
            flush()
            i += 1
            continue
        para.append(s)
        i += 1
    flush()
    doc.save(dst)


if __name__ == "__main__":
    convert(sys.argv[1], sys.argv[2])
    print("written", sys.argv[2])
