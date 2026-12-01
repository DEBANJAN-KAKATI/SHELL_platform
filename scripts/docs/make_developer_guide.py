"""Build documentation/ILS_Developer_Guide.docx from documentation/ILS_Developer_Guide.md.

Usage:  python3 scripts/docs/make_developer_guide.py
Needs pandoc (equations become Word equations) and python-docx. The diagrams in documentation/img/ are rendered from
scripts/docs/diagrams/*.html with Playwright (see scripts/docs/README.md).
"""
import subprocess
import sys
import tempfile
from pathlib import Path

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Cm

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "documentation" / "ILS_Developer_Guide.md"
OUT = ROOT / "documentation" / "ILS_Developer_Guide.docx"
PDF = ROOT / "documentation" / "ILS_Developer_Guide.pdf"
CSS = Path(__file__).resolve().parent / "developer_guide.css"
NAVY, GREY = RGBColor(0x0E, 0x28, 0x41), RGBColor(0x5A, 0x5A, 0x5A)


def reference_doc(path):
    """pandoc's default reference.docx with the house style (Calibri, navy headings)."""
    subprocess.run(["pandoc", "-o", str(path), "--print-default-data-file", "reference.docx"], check=True)
    doc = Document(path)
    by_name = {st.name.lower(): st for st in doc.styles}
    for name in ("normal", "body text", "first paragraph", "compact"):
        style = by_name.get(name)
        if style is not None:
            style.font.name, style.font.size = "Calibri", Pt(10.5)
    for level, size in ((1, 16), (2, 13), (3, 11.5)):
        style = by_name.get(f"heading {level}")
        if style is not None:
            style.font.name, style.font.size, style.font.bold, style.font.color.rgb = "Calibri", Pt(size), True, NAVY
    for name, size in (("title", 26), ("subtitle", 14)):
        style = by_name.get(name)
        if style is not None:
            style.font.name, style.font.size, style.font.color.rgb = "Calibri", Pt(size), NAVY
    for section in doc.sections:
        section.left_margin = section.right_margin = Cm(2.0)
        section.top_margin = section.bottom_margin = Cm(2.0)
    doc.save(path)


def shade(cell, color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), color)
    tc_pr.append(shd)


def borders(table):
    tbl_pr = table._tbl.tblPr
    el = OxmlElement("w:tblBorders")
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        b = OxmlElement(f"w:{edge}")
        b.set(qn("w:val"), "single")
        b.set(qn("w:sz"), "4")
        b.set(qn("w:color"), "C9CED6")
        el.append(b)
    tbl_pr.append(el)


def finish(path):
    doc = Document(path)
    for table in doc.tables:
        borders(table)
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        for i, row in enumerate(table.rows):
            for cell in row.cells:
                if i == 0:
                    shade(cell, "0E2841")
                for paragraph in cell.paragraphs:
                    for run in paragraph.runs:
                        run.font.size = Pt(9)
                        if i == 0:
                            run.font.bold = True
                            run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    for paragraph in doc.paragraphs:                     # "Table n: …" captions in grey
        if paragraph.text.startswith("Table ") and ":" in paragraph.text[:10]:
            for run in paragraph.runs:
                run.font.size, run.font.bold, run.font.color.rgb = Pt(9.5), True, GREY
    doc.save(path)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        ref = Path(tmp) / "reference.docx"
        reference_doc(ref)
        subprocess.run(["pandoc", str(SRC), "-o", str(OUT), "--reference-doc", str(ref), "--toc", "--toc-depth=2",
                        "--resource-path", str(SRC.parent), "-M", "toc-title=Contents"], check=True)
    finish(OUT)
    print("written", OUT)
    pdf()


def pdf():
    """The same guide as PDF (HTML with MathML, printed by Chromium through Playwright): Word shows the .docx equations,
    other viewers / LibreOffice may not."""
    html = SRC.with_suffix(".html")
    subprocess.run(["pandoc", str(SRC), "-s", "--mathml", "--toc", "--toc-depth=2", "-M", "toc-title=Contents",
                    "--css", str(CSS), "--embed-resources", "--resource-path", str(SRC.parent), "-o", str(html)], check=True)
    script = (
        "const { chromium } = require('playwright');(async () => {const b = await chromium.launch();"
        "const p = await b.newPage(); await p.goto('file://' + process.argv[1]);"
        "await p.pdf({ path: process.argv[2], format: 'A4', printBackground: true, margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' },"
        "displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style=\"font-size:8px;width:100%;text-align:center;color:#5a5a5a\">"
        "ILS Dashboard — Developer Guide · page <span class=pageNumber></span> / <span class=totalPages></span></div>' });"
        "await b.close(); })();")
    try:
        subprocess.run(["node", "-e", script, str(html), str(PDF)], check=True)
        print("written", PDF)
    finally:
        html.unlink(missing_ok=True)


if __name__ == "__main__":
    sys.exit(main())
