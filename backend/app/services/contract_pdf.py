"""PDF output for contracts (with signature certificate) and tax invoices, using ReportLab."""

from datetime import timedelta
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core import crypto
from app.core.config import settings
from app.core.utils import ensure_utc, inr, rupees_in_words
from app.models.constants import ENTITY_TYPES, STATES

INK = colors.HexColor("#1f2933")
MUTED = colors.HexColor("#616e7c")
ACCENT = colors.HexColor("#b4540a")
LINE = colors.HexColor("#d9dee3")

_base = getSampleStyleSheet()
BODY = ParagraphStyle("body", parent=_base["BodyText"], fontName="Helvetica", fontSize=9.5, leading=13.5, textColor=INK, alignment=TA_JUSTIFY, spaceAfter=4)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=8, leading=11, textColor=MUTED, alignment=0)
H1 = ParagraphStyle("h1", parent=BODY, fontName="Helvetica-Bold", fontSize=17, leading=21, alignment=TA_CENTER, spaceAfter=2)
H2 = ParagraphStyle("h2", parent=BODY, fontName="Helvetica-Bold", fontSize=10.5, leading=14, spaceBefore=8, spaceAfter=2, alignment=0)
CENTER = ParagraphStyle("center", parent=BODY, alignment=TA_CENTER, textColor=MUTED, fontSize=9)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.5, leading=11, alignment=0, spaceAfter=0)
CELL_R = ParagraphStyle("cellr", parent=CELL, alignment=2)


def money(paise: int) -> str:
    return inr(paise).replace("₹", "Rs. ")


def _ist(dt) -> str:
    return (ensure_utc(dt) + timedelta(hours=5, minutes=30)).strftime("%d %b %Y, %H:%M IST")


def _p(text: str, style=BODY) -> Paragraph:
    return Paragraph(text, style)


def _safe(text) -> str:
    return escape(str(text or ""))


def _footer(label: str, watermark: str | None = None):
    def draw(canvas, doc):
        canvas.saveState()
        if watermark:
            canvas.setFont("Helvetica-Bold", 70)
            canvas.setFillColor(colors.Color(0.85, 0.85, 0.85, alpha=0.35))
            canvas.translate(A4[0] / 2, A4[1] / 2)
            canvas.rotate(40)
            canvas.drawCentredString(0, 0, watermark)
            canvas.restoreState()
            canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 10 * mm, label)
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    return draw


def contract_pdf(c: dict, executed: bool) -> bytes:
    from app.services.contract_text import clauses

    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm, title=c["terms"]["title"], author=settings.app_name)
    story: list = [
        _p(_safe(c["terms"]["title"]), H1),
        _p(f"Agreement no. {c['number']}  |  Revision {c['revision']}", CENTER),
        Spacer(1, 6),
    ]
    for cl in clauses(c):
        block = [_p(f"{cl['number']}. {_safe(cl['heading'])}", H2)]
        for para in cl.get("paras", []):
            block.append(_p(para))
        for b in cl.get("bullets", []):
            block.append(_p(f"&bull;&nbsp; {_safe(b)}"))
        story.extend(block)

    story.append(Spacer(1, 6))
    story.append(_p("Payment and tax summary", H2))
    tax = c["tax"]
    rows = [["Item", "Amount"], ["Sponsorship fee (excluding GST)", money(tax["amount"])]]
    g = tax["gst"]
    if g["mode"] != "none":
        label = "GST under reverse charge (paid by Sponsor)" if g["mode"] == "rcm" else "GST charged on invoice"
        if g["supply_type"] == "intra":
            rows += [[f"{label}: CGST", money(g["cgst"])], [f"{label}: SGST", money(g["sgst"])]]
        else:
            rows.append([f"{label}: IGST", money(g["igst"])])
    if tax["tds"]["applies"]:
        rows.append([f"TDS deducted by Sponsor at {tax['tds']['rate_percent']}%", "- " + money(tax["tds"]["amount"])])
    rows.append(["Sponsor pays to Organiser", money(tax["payable_to_organizer"])])
    rows.append(["Sponsor pays to government (TDS + reverse-charge GST)", money(tax["paid_to_government_by_sponsor"])])
    rows.append(["Sponsor's total outlay", money(tax["sponsor_total_outlay"])])
    t = Table([[_p(_safe(a), CELL), _p(_safe(b), CELL_R)] for a, b in rows], colWidths=[120 * mm, 50 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1ece6")), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE")]))
    story.append(t)
    story.append(_p("Amounts are computed on current rules for the parties' details on the date of agreement and may differ if a party's registration or tax status changes.", SMALL))

    story.append(PageBreak())
    story.append(_p("Execution and signature certificate", H1))
    story.append(_p("Electronic signatures under the Information Technology Act, 2000", CENTER))
    story.append(Spacer(1, 8))
    sig_rows = []
    for role, label in (("sponsor", "Sponsor"), ("organizer", "Organiser")):
        p = c["parties"][role]
        s = (c.get("signatures") or {}).get(role)
        pan = crypto.decrypt(p.get("pan_enc"))
        lines = [
            f"<b>{label}: {_safe(p['name'])}</b>",
            f"{_safe(ENTITY_TYPES.get(p['entity_type'], ''))}  |  PAN {_safe(pan)}" + (f"  |  GSTIN {_safe(p['gstin'])}" if p.get("gstin") else ""),
            f"{_safe(p['address'])}, {_safe(p['city'])}, {_safe(STATES.get(p['state'], ''))}",
        ]
        if s:
            lines += [
                f"<b>Signed electronically by {_safe(s['signatory_name'])}, {_safe(s['designation'])}</b>",
                f"Signed at: {_ist(s['signed_at'])}",
                f"Verification: one-time code sent to {_safe(s['otp_sent_to'])}",
                f"IP address: {_safe(s.get('ip') or 'not recorded')}",
                f"Document fingerprint (SHA-256): {_safe(s['content_hash'])}",
            ]
        else:
            lines.append("<b>Not yet signed</b>")
        sig_rows.append([[_p(x, CELL) for x in lines]])
    tbl = Table(sig_rows, colWidths=[170 * mm])
    tbl.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE), ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)]))
    story.append(tbl)
    story.append(Spacer(1, 8))
    story.append(_p(f"Agreement no. {c['number']}, revision {c['revision']}. The fingerprint above is a SHA-256 hash of the agreed terms and party details. Changing any term changes the fingerprint, which is how tampering is detected.", SMALL))
    if executed and c.get("executed_at"):
        story.append(_p(f"Fully executed on {_ist(c['executed_at'])}.", SMALL))
    stamp = c.get("stamp")
    if stamp:
        story.append(_p(f"Stamp duty recorded: certificate {_safe(stamp['certificate_no'])}, {_safe(stamp['state'])}, {money(stamp['amount_paise'])}.", SMALL))
    else:
        story.append(_p("Stamp duty: not yet recorded on the platform.", SMALL))

    label = f"{c['number']}  |  {settings.app_name}" + ("" if executed else "  |  DRAFT, NOT EXECUTED")
    marker = None if executed else "DRAFT"
    doc.build(story, onFirstPage=_footer(label, marker), onLaterPages=_footer(label, marker))
    return buf.getvalue()


def invoice_pdf(inv: dict) -> bytes:
    buf = BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=18 * mm, title=f"Invoice {inv['number']}", author=settings.app_name)
    tax = inv["tax"]
    g = tax["gst"]
    sup, rec = inv["supplier"], inv["recipient"]
    title = "TAX INVOICE" if g["mode"] == "forward" else "INVOICE"

    def party(label: str, p: dict) -> list:
        pan = crypto.decrypt(p.get("pan_enc"))
        lines = [f"<b>{label}</b>", f"<b>{_safe(p['name'])}</b>", f"{_safe(p['address'])}", f"{_safe(p['city'])}, {_safe(STATES.get(p['state'], ''))}", f"PAN: {_safe(pan)}"]
        if p.get("gstin"):
            lines.append(f"GSTIN: {_safe(p['gstin'])}")
        return [_p(x, CELL) for x in lines]

    story: list = [_p(title, H1)]
    if g["mode"] == "rcm":
        story.append(_p("Tax is payable by the recipient on reverse charge basis", CENTER))
    story.append(Spacer(1, 6))
    meta = Table(
        [[_p(f"<b>Invoice no.</b> {_safe(inv['number'])}", CELL), _p(f"<b>Date</b> {_ist(inv['issued_at'])[:11]}", CELL), _p(f"<b>Contract</b> {_safe(inv['contract_number'])}", CELL)]],
        colWidths=[60 * mm, 55 * mm, 55 * mm],
    )
    story += [meta, Spacer(1, 6)]
    pt = Table([[party("Supplier (Organiser)", sup), party("Recipient (Sponsor)", rec)]], colWidths=[85 * mm, 85 * mm])
    pt.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.5, LINE), ("INNERGRID", (0, 0), (-1, -1), 0.5, LINE), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story += [pt, Spacer(1, 6)]
    story.append(_p(f"Place of supply: {_safe(g['place_of_supply_name'] or '-')}  |  Reverse charge: {'Yes' if g['mode'] == 'rcm' else 'No'}  |  SAC: {_safe(g['sac'])}", CELL))
    story.append(Spacer(1, 4))
    rows = [["Description", "Taxable value"], [inv["description"], money(inv["taxable_value"])]]
    if g["mode"] == "forward":
        if g["supply_type"] == "intra":
            half = str(float(g["rate_percent"]) / 2).rstrip("0").rstrip(".")
            rows += [[f"CGST @ {half}%", money(g["cgst"])], [f"SGST @ {half}%", money(g["sgst"])]]
        else:
            rows.append([f"IGST @ {g['rate_percent']}%", money(g["igst"])])
    rows.append(["<b>Invoice total</b>", f"<b>{money(tax['invoice_total'])}</b>"])
    t = Table([[_p(_safe(a) if "<b>" not in a else a, CELL), _p(b, CELL_R)] for a, b in rows], colWidths=[120 * mm, 50 * mm])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1ece6")), ("LINEBELOW", (0, 0), (-1, -1), 0.4, LINE)]))
    story += [t, Spacer(1, 4), _p(f"Amount in words: {rupees_in_words(tax['invoice_total'])}", CELL), Spacer(1, 8)]
    if g["mode"] == "rcm":
        story.append(_p(f"GST of {money(g['total'])} on this supply is payable by the recipient under reverse charge and is not included in the invoice total.", CELL))
    if tax["tds"]["applies"]:
        story.append(_p(f"TDS of {money(tax['tds']['amount'])} at {tax['tds']['rate_percent']}% ({_safe(tax['tds']['reference'])}) will be deducted by the recipient from this payment. Net payable to supplier: {money(tax['payable_to_organizer'])}.", CELL))
    if g["mode"] == "none":
        story.append(_p("The supplier is not registered under GST. No GST is charged.", CELL))
    story.append(Spacer(1, 10))
    story.append(_p(f"Generated through {settings.app_name} on behalf of the supplier. This is a computer-generated invoice.", SMALL))
    label = f"{inv['number']}  |  {settings.app_name}"
    doc.build(story, onFirstPage=_footer(label), onLaterPages=_footer(label))
    return buf.getvalue()


