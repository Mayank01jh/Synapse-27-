from decimal import Decimal

import pytest

from app.services.identity import gstin_checksum_char, is_valid_gstin, is_valid_pan
from app.services.tax import Party, compute_tax, gst_mode_for, split_installments

HR = "06"  # Haryana
MH = "27"  # Maharashtra
LAKH = 100_000 * 100


def rupees(n: int) -> int:
    return n * 100


def test_rcm_when_trust_organiser_and_company_sponsor_intra_state():
    sponsor = Party("company", HR, "06AAACX1234A1Z5")
    organizer = Party("trust", HR)
    r = compute_tax(LAKH, sponsor, organizer)
    assert r.gst_mode == "rcm"
    assert (r.cgst, r.sgst, r.igst) == (rupees(9000), rupees(9000), 0)
    assert r.invoice_total == LAKH  # organiser's invoice carries no GST
    assert r.tds_applies and r.tds_rate == "2" and r.tds_amount == rupees(2000)
    assert r.payable_to_organizer == LAKH - rupees(2000)
    assert r.paid_to_government_by_sponsor == rupees(2000) + rupees(18000)
    assert r.sponsor_total_outlay == LAKH + rupees(18000)


def test_rcm_inter_state_uses_igst():
    r = compute_tax(LAKH, Party("llp", MH), Party("society", HR))
    assert r.gst_mode == "rcm" and r.supply_type == "inter"
    assert (r.cgst, r.sgst, r.igst) == (0, 0, rupees(18000))


def test_company_organiser_charges_gst_forward_even_to_company_sponsor():
    # Notification 07/2025-CT(Rate): no reverse charge when the supplier is a body corporate.
    sponsor = Party("company", HR, "06AAACX1234A1Z5")
    organizer = Party("section8_company", HR, "06AAACN1234A1Z5")
    r = compute_tax(LAKH, sponsor, organizer)
    assert r.gst_mode == "forward"
    assert r.invoice_total == LAKH + rupees(18000)
    # TDS is on the amount excluding GST
    assert r.tds_amount == rupees(2000)
    assert r.payable_to_organizer == LAKH + rupees(18000) - rupees(2000)
    assert r.paid_to_government_by_sponsor == rupees(2000)


def test_no_gst_for_unregistered_organiser_and_non_corporate_sponsor():
    r = compute_tax(LAKH, Party("individual", HR), Party("individual", HR))
    assert r.gst_mode == "none" and r.gst_total == 0
    # individual sponsor is not liable to deduct TDS unless audited
    assert not r.tds_applies and r.tds_amount == 0
    assert r.payable_to_organizer == LAKH


def test_individual_sponsor_under_audit_deducts_one_percent_from_individual_payee():
    sponsor = Party("proprietorship", HR, tax_audit_applicable=True)
    organizer = Party("individual", HR)
    r = compute_tax(rupees(50_000), sponsor, organizer)
    assert r.tds_rate == "1" and r.tds_amount == rupees(500)


def test_forward_charge_for_registered_non_corporate_organiser_with_individual_sponsor():
    r = compute_tax(LAKH, Party("individual", MH), Party("educational_institution", HR, "06AAATX1234A1Z5"))
    assert r.gst_mode == "forward"
    assert r.supply_type == "inter" and r.igst == rupees(18000)


@pytest.mark.parametrize(
    ("amount", "before", "applies"),
    [
        (rupees(30_000), 0, False),  # exactly the limit is not "exceeding"
        (rupees(30_001), 0, True),
        (rupees(25_000), rupees(75_000), False),  # total exactly 1,00,000
        (rupees(25_000), rupees(75_001), True),  # crosses the annual limit
    ],
)
def test_tds_thresholds(amount, before, applies):
    r = compute_tax(amount, Party("company", HR), Party("society", HR), fy_paid_before=before)
    assert r.tds_applies is applies


def test_lower_deduction_certificate_replaces_default_rate():
    organizer = Party("trust", HR, lower_tds_rate=Decimal("0"))
    r = compute_tax(LAKH, Party("company", HR), organizer)
    assert r.tds_amount == 0 and not r.tds_applies

    organizer = Party("trust", HR, lower_tds_rate=Decimal("0.5"))
    r = compute_tax(LAKH, Party("company", HR), organizer)
    assert r.tds_amount == rupees(500)


def test_tds_rounds_to_nearest_rupee():
    # 2% of Rs 77,777 = 1555.54 -> Rs 1,556
    r = compute_tax(rupees(77_777), Party("company", HR), Party("society", HR))
    assert r.tds_amount == rupees(1556)


def test_odd_amount_gst_components_are_equal_halves():
    r = compute_tax(12_345_67, Party("company", HR), Party("society", HR))
    assert r.cgst == r.sgst
    assert r.gst_total == r.cgst + r.sgst


def test_split_installments_adds_up():
    parts = split_installments(10_000_01, [50, 30, 20])
    assert sum(parts) == 10_000_01
    assert parts[0] == 10_000_01 * 50 // 100
    with pytest.raises(ValueError):
        split_installments(1000, [50, 40])


def test_gst_mode_helper():
    assert gst_mode_for(Party("society", HR), Party("partnership_firm", HR)) == "rcm"
    assert gst_mode_for(Party("society", HR), Party("proprietorship", HR)) == "none"
    assert gst_mode_for(Party("society", HR, "06AAATX1234A1Z5"), Party("proprietorship", HR)) == "forward"


def test_identifier_validation():
    assert is_valid_pan("ABCDE1234F") and not is_valid_pan("abcde1234f") and not is_valid_pan("ABCD12345F")
    assert is_valid_gstin("27AAPFU0939F1ZV")
    assert not is_valid_gstin("27AAPFU0939F1ZW")  # wrong checksum
    body = "06AAACX1234A1Z"
    assert is_valid_gstin(body + gstin_checksum_char(body))
    assert not is_valid_gstin("99AAPFU0939F1ZV")  # unknown state code
