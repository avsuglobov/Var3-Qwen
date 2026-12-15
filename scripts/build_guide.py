# -*- coding: utf-8 -*-
"""build_guide.py — сборка «Руководство пользователя» (DOCX → PDF) по образцу исходного документа.

Два прохода: pass 1 строит DOCX с заглушками номеров страниц в содержании, конвертирует в PDF,
находит страницы заголовков; pass 2 перестраивает с реальными номерами и конвертирует заново.
Запуск: python3 /home/z/my-project/scripts/build_guide.py [--shots DIR] [--out PREFIX]
"""
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from guide_content1 import CH1_7 as B1, COVER
from guide_content2 import CH8_10 as B2, TOC

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING, WD_TAB_ALIGNMENT, WD_TAB_LEADER
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

SHOTS = Path("/tmp/guide/shots")
OUT_DIR = Path("/home/z/my-project/download")
OUT_DOCX = OUT_DIR / "AI_Workspace_Руководство_пользователя.docx"
OUT_PDF = OUT_DIR / "AI_Workspace_Руководство_пользователя.pdf"

BODY_FONT = "Calibri"
MONO_FONT = "Liberation Mono"
ACCENT = RGBColor(0xB8, 0x43, 0x1A)
GRAY = RGBColor(0x66, 0x66, 0x66)

def set_font(run, name=BODY_FONT, size=12, bold=False, italic=False, color=None):
    run.font.name = name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    if color is not None:
        run.font.color.rgb = color
    rPr = run._element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.append(rFonts)
    for a in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(a), name)

def add_page_field(paragraph, fmt="arabic"):
    run = paragraph.add_run()
    fld1 = OxmlElement("w:fldChar"); fld1.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText"); instr.set(qn("xml:space"), "preserve")
    instr.text = f" PAGE \\* {fmt} \\* MERGEFORMAT "
    fld2 = OxmlElement("w:fldChar"); fld2.set(qn("w:fldCharType"), "end")
    run._element.append(fld1); run._element.append(instr); run._element.append(fld2)
    set_font(run, size=9, color=GRAY)

def style_footer(section, fmt):
    p = section.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in list(p.runs):
        r._element.getparent().remove(r._element)
    add_page_field(p, fmt)

def style_header(section):
    p = section.header.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for r in list(p.runs):
        r._element.getparent().remove(r._element)
    run = p.add_run("AI Workspace — Руководство пользователя")
    set_font(run, size=9, color=GRAY)

def start_numbering(section, start, fmt=None):
    sectPr = section._sectPr
    pgNumType = sectPr.find(qn("w:pgNumType"))
    if pgNumType is None:
        pgNumType = OxmlElement("w:pgNumType")
        sectPr.append(pgNumType)
    pgNumType.set(qn("w:start"), str(start))
    if fmt:
        pgNumType.set(qn("w:fmt"), fmt)

def para(doc, text, size=12, bold=False, italic=False, color=None, align=None, space_after=6, space_before=0, style=None, keep_next=False, line=1.15):
    p = doc.add_paragraph()
    if style:
        p.style = doc.styles[style]
    pf = p.paragraph_format
    pf.space_after = Pt(space_after)
    pf.space_before = Pt(space_before)
    pf.line_spacing = line
    if keep_next:
        pf.keep_with_next = True
    if align is not None:
        p.alignment = align
    run = p.add_run(text)
    set_font(run, size=size, bold=bold, italic=italic, color=color)
    return p

def heading(doc, text, level):
    p = doc.add_paragraph(style=f"Heading {level}")
    p.paragraph_format.space_before = Pt(14 if level == 1 else 10)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    run = p.add_run(text)
    set_font(run, size=14 if level == 1 else 12.5, bold=True, color=RGBColor(0x1F, 0x1F, 0x1F) if level == 1 else ACCENT)
    return p

def add_table(doc, title, headers, rows, widths):
    para(doc, title, size=11, bold=True, space_before=8, space_after=4, keep_next=True)
    t = doc.add_table(rows=1 + len(rows), cols=len(headers))
    t.style = doc.styles["Table Grid"]
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    total = Cm(16.5)
    for j, w in enumerate(widths):
        for cell in t.columns[j].cells:
            cell.width = int(total * w)
    trPr = t.rows[0]._element.get_or_add_trPr()
    tblHeader = OxmlElement("w:tblHeader"); tblHeader.set(qn("w:val"), "true")
    trPr.append(tblHeader)
    for j, h in enumerate(headers):
        c = t.rows[0].cells[j]
        c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
        r = c.paragraphs[0].add_run(h)
        set_font(r, size=10.5, bold=True)
        shd = OxmlElement("w:shd"); shd.set(qn("w:val"), "clear"); shd.set(qn("w:fill"), "F2F2F2")
        c._element.get_or_add_tcPr().append(shd)
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            c = t.rows[i + 1].cells[j]
            c.paragraphs[0].paragraph_format.line_spacing = 1.0
            c.paragraphs[0].paragraph_format.space_after = Pt(0)
            r = c.paragraphs[0].add_run(str(val))
            set_font(r, size=10)
    return t

def add_figure(doc, num, caption):
    img = SHOTS / f"fig{num:02d}.png"
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before = Pt(8)
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.keep_with_next = True
    run = p.add_run()
    run.add_picture(str(img), width=Cm(16.0))  # высота по аспекту автоматически
    cap = para(doc, f"Рисунок {num} — {caption}", size=10.5, italic=False, color=GRAY, space_after=10)
    return cap

def add_code(doc, text):
    p = doc.add_paragraph()
    pf = p.paragraph_format
    pf.left_indent = Cm(0.75)
    pf.space_before = Pt(4)
    pf.space_after = Pt(8)
    pf.line_spacing = 1.0
    run = p.add_run(text)
    set_font(run, name=MONO_FONT, size=9.5, color=RGBColor(0x33, 0x33, 0x33))
    return p

def build(toc_pages: dict | None, docx_path: Path):
    doc = Document()
    # поля страницы как в исходнике (Word по умолчанию)
    for s in doc.sections:
        s.top_margin, s.bottom_margin = Cm(2.0), Cm(2.0)
        s.left_margin, s.right_margin = Cm(2.2), Cm(1.8)

    # ---------- обложка (секция 1: без колонтитулов)
    sec1 = doc.sections[0]
    sec1.different_first_page_header_footer = False
    sec1.header.is_linked_to_previous = False
    sec1.footer.is_linked_to_previous = False
    para(doc, COVER["kicker"], size=11, bold=True, color=ACCENT, align=WD_ALIGN_PARAGRAPH.CENTER, space_before=60, space_after=30)
    for line in COVER["title"].split("\n"):
        para(doc, line, size=34, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=2, line=1.05)
    para(doc, COVER["subtitle"], size=13, color=GRAY, align=WD_ALIGN_PARAGRAPH.CENTER, space_before=18, space_after=40)
    for m in COVER["meta"]:
        para(doc, m, size=11, color=GRAY, align=WD_ALIGN_PARAGRAPH.CENTER, space_after=3)
    para(doc, COVER["footer"], size=11, bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, space_before=90, space_after=0)

    # ---------- содержание (секция 2: римские номера)
    sec2 = doc.add_section(WD_SECTION.NEW_PAGE)
    sec2.header.is_linked_to_previous = False
    sec2.footer.is_linked_to_previous = False
    style_header(sec2)
    style_footer(sec2, "roman")
    start_numbering(sec2, 1, fmt="upperRoman")
    para(doc, "Содержание", size=14, bold=True, space_after=10)
    for lvl, text in TOC:
        p = doc.add_paragraph()
        pf = p.paragraph_format
        pf.space_after = Pt(2)
        pf.line_spacing = 1.15
        pf.left_indent = Cm(0 if lvl == 1 else 0.75)
        pf.tab_stops.add_tab_stop(Cm(16.4), WD_TAB_ALIGNMENT.RIGHT, WD_TAB_LEADER.DOTS)
        num = toc_pages.get(text, "…") if toc_pages else "…"
        run = p.add_run(f"{text}\t{num}")
        set_font(run, size=11, bold=(lvl == 1))

    # ---------- тело (секция 3: арабские с 1)
    sec3 = doc.add_section(WD_SECTION.NEW_PAGE)
    sec3.header.is_linked_to_previous = False
    sec3.footer.is_linked_to_previous = False
    style_header(sec3)
    style_footer(sec3, "arabic")
    start_numbering(sec3, 1, fmt="decimal")

    fig_no = 0
    for block in B1 + B2:
        kind = block[0]
        if kind == "h1":
            heading(doc, block[1], 1)
        elif kind == "h2":
            heading(doc, block[1], 2)
        elif kind == "p":
            text = block[1]
            if text.startswith("Шаг "):
                p = para(doc, text, space_after=4)
                # «Шаг N.» — полужирно
                head, _, rest = text.partition(". ")
                p.runs[0].text = ""
                r1 = p.add_run(head + ". ")
                set_font(r1, size=12, bold=True)
                r2 = p.add_run(rest)
                set_font(r2, size=12)
            else:
                para(doc, text)
        elif kind == "fig":
            fig_no = block[1]
            add_figure(doc, block[1], block[2])
        elif kind == "table":
            _, title, headers, rows = block
            widths = {3: [0.18, 0.34, 0.48], 2: [0.24, 0.76]}.get(len(headers))
            if len(headers) == 3 and title.startswith("Таблица 6"):
                widths = [0.06, 0.42, 0.52]
            elif len(headers) == 3 and title.startswith("Таблица 2"):
                widths = [0.14, 0.44, 0.42]
            elif len(headers) == 3 and title.startswith("Таблица 4"):
                widths = [0.16, 0.26, 0.58]
            add_table(doc, title, headers, rows, widths)
        elif kind == "code":
            add_code(doc, block[1])
    doc.save(str(docx_path))

def to_pdf(docx_path: Path):
    subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", str(OUT_DIR), str(docx_path)], check=True, capture_output=True)

def find_heading_pages(pdf_path: Path):
    """Номера страниц PDF, где встречается заголовок (для TOC; тело начинается с 4-й страницы PDF)."""
    out = subprocess.run(["pdftotext", "-layout", str(pdf_path), "-"], capture_output=True, text=True).stdout
    pages = out.split("\f")
    res = {}
    for lvl, text in TOC:
        # заголовок — строка, начинающаяся с текста (в тексте главы «1. О платформе…»)
        for i, pg in enumerate(pages):
            norm = " ".join(pg.split())
            if text in norm and i >= 3:  # пропускаем обложку и само содержание
                res[text] = i - 3 + 1  # арабский номер тела
                break
    return res

if __name__ == "__main__":
    OUT_DIR.mkdir(exist_ok=True)
    # проход 1: заглушки
    build(None, OUT_DOCX)
    to_pdf(OUT_DOCX)
    pages = find_heading_pages(OUT_PDF)
    missing = [t for _, t in TOC if t not in pages]
    print("pass1: найдено", len(pages), "из", len(TOC), "; нет:", missing)
    # проход 2: реальные номера
    build(pages, OUT_DOCX)
    to_pdf(OUT_DOCX)
    pages2 = find_heading_pages(OUT_PDF)
    drift = [t for _, t in TOC if pages.get(t) != pages2.get(t)]
    print("pass2: сдвиг номеров:", drift if drift else "нет")
    import json
    print(json.dumps(pages2, ensure_ascii=False, indent=0))
