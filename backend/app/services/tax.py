"""Tax engine for cash sponsorship payments in India.

Pure functions, no I/O. All money is integer paise; rates are Decimal.

What it models (verify with a chartered accountant before relying on it for filing):

GST on sponsorship services (SAC 998397, 18%)
  * Organiser is a body corporate (company, Section 8 company, LLP): organiser charges GST under
    forward charge if registered. Notification No. 07/2025-Central Tax (Rate), 16 Jan 2025, removed
    reverse charge for sponsorship supplied by body corporates.
  * Organiser is not a body corporate (trust, society, individual, club, educational institution...)
    and the sponsor is a body corporate or partnership firm: the sponsor pays GST under reverse
    charge (CGST Act s.9(3), Notification No. 13/2017-Central Tax (Rate)). The organiser's invoice
    carries no GST.
  * Otherwise, forward charge if the organiser is GST-registered, else no GST.
  * Place of supply for B2B services is the recipient's (sponsor's) state. Same state as the
    organiser gives CGST + SGST, different state gives IGST.

TDS paid by the sponsor, Income-tax Act 2025 s.393(1) Table 6(i) (old s.194C)
  * 1% when the payee is an individual, HUF or proprietorship; 2% for everyone else.
  * Applies when a single payment exceeds Rs 30,000 or the year's total to that payee exceeds
    Rs 1,00,000.
  * Individuals, HUFs and proprietors deduct only if their accounts are subject to tax audit.
  * A lower or nil deduction certificate held by the organiser replaces the default rate.
  * TDS is computed on the amount excluding GST (GST is shown separately), rounded to the nearest rupee.
"""

from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from app.core.config import settings
from app.models.constants import BODY_CORPORATE, INDIVIDUAL_LIKE, RCM_RECIPIENTS, STATES

PAISE = Decimal(1)
HUNDRED = Decimal(100)


@dataclass
class Party:
    entity_type: str
    state_code: str = ""  # two-digit GST state code
    gstin: str = ""
    tax_audit_applicable: bool = False  # sponsor side: individual/HUF/proprietor under tax audit
    lower_tds_rate: Decimal | None = None  # organiser side: valid lower/nil deduction certificate

    @property
    def gst_registered(self) -> bool:
        return bool(self.gstin)


@dataclass
class TaxResult:
    amount: int
    gst_mode: str  # forward | rcm | none
    gst_rate: str
    supply_type: str  # intra | inter | none
    place_of_supply: str
    cgst: int = 0
    sgst: int = 0
    igst: int = 0
    gst_total: int = 0
    tds_applies: bool = False
    tds_rate: str = "0"
    tds_amount: int = 0
    tds_reference: str = "Income-tax Act 2025, s.393(1) Table 6(i)"
    invoice_total: int = 0  # organiser's invoice value (amount plus forward-charge GST)
    payable_to_organizer: int = 0  # what the sponsor transfers to the organiser after TDS
    paid_to_government_by_sponsor: int = 0  # TDS plus reverse-charge GST
    sponsor_total_outlay: int = 0
    sac: str = ""
    notes: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "amount": self.amount,
            "gst": {
                "mode": self.gst_mode,
                "rate_percent": self.gst_rate,
                "supply_type": self.supply_type,
                "place_of_supply": self.place_of_supply,
                "place_of_supply_name": STATES.get(self.place_of_supply, ""),
                "cgst": self.cgst,
                "sgst": self.sgst,
                "igst": self.igst,
                "total": self.gst_total,
                "sac": self.sac,
            },
            "tds": {
                "applies": self.tds_applies,
                "rate_percent": self.tds_rate,
                "amount": self.tds_amount,
                "reference": self.tds_reference,
            },
            "invoice_total": self.invoice_total,
            "payable_to_organizer": self.payable_to_organizer,
            "paid_to_government_by_sponsor": self.paid_to_government_by_sponsor,
            "sponsor_total_outlay": self.sponsor_total_outlay,
            "notes": self.notes,
            "warnings": self.warnings,
        }


def _q(value: Decimal) -> int:
    return int(value.quantize(PAISE, rounding=ROUND_HALF_UP))


def _pct(amount: int, rate: Decimal) -> int:
    return _q(Decimal(amount) * rate / HUNDRED)


def gst_mode_for(organizer: Party, sponsor: Party) -> str:
    if organizer.entity_type not in BODY_CORPORATE and sponsor.entity_type in RCM_RECIPIENTS:
        return "rcm"
    return "forward" if organizer.gst_registered else "none"


def compute_tax(
    amount: int,
    sponsor: Party,
    organizer: Party,
    fy_paid_before: int = 0,
) -> TaxResult:
    """Tax for one payment of `amount` paise (sponsorship value excluding GST).

    `fy_paid_before` is what this sponsor has already paid this organiser in the financial year,
    used for the Rs 1,00,000 annual TDS threshold.
    """
    if amount <= 0:
        raise ValueError("amount must be positive")

    gst_rate = settings.gst_rate_percent
    mode = gst_mode_for(organizer, sponsor)
    supplier_state = organizer.state_code
    recipient_state = sponsor.state_code or supplier_state
    place_of_supply = recipient_state
    intra = bool(supplier_state) and supplier_state == recipient_state

    result = TaxResult(
        amount=amount,
        gst_mode=mode,
        gst_rate=str(gst_rate.normalize()),
        supply_type="none",
        place_of_supply=place_of_supply,
        sac=settings.sponsorship_sac,
    )

    # ---- GST ----
    if mode == "none":
        result.notes.append(
            "No GST: the organiser is not registered under GST and the sponsor is not a body corporate "
            "or partnership firm. The organiser must register once its turnover crosses the GST threshold."
        )
    else:
        result.supply_type = "intra" if intra else "inter"
        if intra:
            half = gst_rate / 2
            result.cgst = _pct(amount, half)
            result.sgst = _pct(amount, gst_rate) - result.cgst  # CGST + SGST always equals the full rate, to the paisa
        else:
            result.igst = _pct(amount, gst_rate)
        result.gst_total = result.cgst + result.sgst + result.igst
        if mode == "rcm":
            result.notes.append(
                "GST is payable by the sponsor under reverse charge (CGST Act s.9(3), Notification "
                "13/2017-Central Tax (Rate)) because the organiser is not a body corporate. The organiser's "
                "invoice shows no GST. The sponsor pays it in cash and may claim input tax credit, subject to the "
                "usual conditions. Reverse charge applies even if the organiser is not registered."
            )
        else:
            result.notes.append(
                "GST is charged by the organiser on the invoice (forward charge). Notification 07/2025-Central "
                "Tax (Rate) removed reverse charge for sponsorship supplied by body corporates."
            )
    if mode != "none" and not sponsor.state_code:
        result.warnings.append("Sponsor state is missing, so the place of supply defaulted to the organiser's state.")
    if mode != "none" and not supplier_state:
        result.warnings.append("Organiser state is missing, so GST is shown as inter-state (IGST). Complete the profile.")
    if sponsor.entity_type == "educational_institution" or organizer.entity_type == "educational_institution":
        result.warnings.append(
            "A university set up by a statute can itself be a body corporate. If that applies, the GST mode "
            "above may change. Confirm with your CA."
        )

    forward_gst = result.gst_total if mode == "forward" else 0
    rcm_gst = result.gst_total if mode == "rcm" else 0

    # ---- TDS ----
    sponsor_must_deduct = sponsor.entity_type not in INDIVIDUAL_LIKE or sponsor.tax_audit_applicable
    single_limit = settings.tds_threshold_single_rupees * 100
    annual_limit = settings.tds_threshold_annual_rupees * 100
    over_threshold = amount > single_limit or (fy_paid_before + amount) > annual_limit

    if not sponsor_must_deduct:
        result.notes.append(
            "No TDS: individuals, HUFs and proprietors deduct TDS on contract payments only if their accounts "
            "are subject to tax audit."
        )
    elif not over_threshold:
        result.notes.append(
            f"No TDS on this payment: it is within the Rs {settings.tds_threshold_single_rupees:,} single-payment "
            f"and Rs {settings.tds_threshold_annual_rupees:,} yearly limits."
        )
    else:
        if organizer.lower_tds_rate is not None:
            rate = organizer.lower_tds_rate
            result.notes.append(
                "TDS uses the lower or nil deduction rate on the organiser's certificate "
                "(old s.197 of the 1961 Act). Keep a copy of the certificate on file."
            )
        elif organizer.entity_type in INDIVIDUAL_LIKE:
            rate = settings.tds_rate_individual_percent
        else:
            rate = settings.tds_rate_other_percent
        result.tds_rate = str(rate.normalize())
        tds_rupees = (Decimal(amount) * rate / HUNDRED / HUNDRED).quantize(Decimal(1), rounding=ROUND_HALF_UP)
        result.tds_amount = int(tds_rupees) * 100
        result.tds_applies = result.tds_amount > 0
        if result.tds_applies:
            result.notes.append(
                f"The sponsor deducts TDS at {result.tds_rate}% on the amount excluding GST, deposits it with the "
                "government and issues Form 16A. The organiser claims the credit in its return."
            )

    # ---- Totals ----
    result.invoice_total = amount + forward_gst
    result.payable_to_organizer = result.invoice_total - result.tds_amount
    result.paid_to_government_by_sponsor = result.tds_amount + rcm_gst
    result.sponsor_total_outlay = result.payable_to_organizer + result.paid_to_government_by_sponsor
    return result


def split_installments(total: int, percents: list[int]) -> list[int]:
    """Split `total` paise by percentage; the last installment absorbs rounding so the parts add up."""
    if sum(percents) != 100:
        raise ValueError("percentages must add up to 100")
    parts = [total * p // 100 for p in percents]
    parts[-1] += total - sum(parts)
    return parts
