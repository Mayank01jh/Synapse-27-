"""The legal text of a sponsorship agreement, built from the structured terms.

This is a sensible commercial template, not legal advice. Have a lawyer review it before relying on it.
"""

from xml.sax.saxutils import escape as _e

from app.core import crypto
from app.core.utils import inr, rupees_in_words
from app.models.constants import CANCELLATION_POLICIES, ENTITY_TYPES, STAMP_BORNE_BY, STATES


def _party_line(role_label: str, p: dict) -> str:
    pan = crypto.decrypt(p.get("pan_enc"))
    bits = [f"<b>{_e(p['name'])}</b>, a {ENTITY_TYPES.get(p['entity_type'], 'entity').lower()}"]
    bits.append(f"having its address at {_e(p['address'])}, {_e(p['city'])}, {STATES.get(p['state'], '')}")
    bits.append(f"PAN {_e(pan)}")
    if p.get("gstin"):
        bits.append(f"GSTIN {_e(p['gstin'])}")
    bits.append(f"acting through {_e(p['signatory_name'])}, {_e(p['signatory_designation'])}")
    return ", ".join(bits) + f' (the "{role_label}")'


def clauses(c: dict) -> list[dict]:
    t = c["terms"]
    sp, org = c["parties"]["sponsor"], c["parties"]["organizer"]
    tax = c["tax"]
    gst = tax["gst"]
    amount = t["amount_paise"]
    mode = gst["mode"]

    if mode == "forward":
        gst_text = (
            f"The Organiser will charge GST at {gst['rate_percent']}% (SAC {gst['sac']}) on each tax invoice, in addition to the "
            f"Sponsorship Fee. On the full fee this is {inr(gst['total'])} "
            f"({'CGST ' + inr(gst['cgst']) + ' and SGST ' + inr(gst['sgst']) if gst['supply_type'] == 'intra' else 'IGST ' + inr(gst['igst'])}). "
            f"The place of supply is {gst['place_of_supply_name'] or 'the Sponsor’s state'}."
        )
    elif mode == "rcm":
        gst_text = (
            f"GST at {gst['rate_percent']}% (SAC {gst['sac']}) on this supply is payable by the Sponsor under reverse charge "
            f"(section 9(3) of the CGST Act, 2017 read with Notification 13/2017-Central Tax (Rate), as amended). "
            f"The Organiser's invoice will not charge GST. On the full fee the Sponsor will pay {inr(gst['total'])} directly to the government."
        )
    else:
        gst_text = (
            "No GST is charged because the Organiser is not registered under GST and reverse charge does not apply to this "
            "transaction. If the Organiser becomes liable to register, GST will apply from that date on the unpaid balance, "
            "at the Sponsor's cost."
        )

    tds = tax["tds"]
    if tds["applies"]:
        tds_text = (
            f"The Sponsor will deduct tax at source at {tds['rate_percent']}% on the Sponsorship Fee excluding GST "
            f"({tds['reference']}), deposit it with the government on time and give the Organiser Form 16A. "
            "The Organiser accepts payment net of this deduction."
        )
    else:
        tds_text = (
            "On current facts no tax is deducted at source on this fee. If the law requires deduction on any payment "
            "(for example because a threshold is crossed), the Sponsor will deduct it and the Organiser accepts payment net of it."
        )

    rows = []
    for i, inst in enumerate(t["installments"], start=1):
        when = "on signing this Agreement" if inst["due_type"] == "on_signing" else f"on or before {inst['due_date']}"
        rows.append(f"Installment {i} ({_e(inst['label'])}): {inst['percent']}% of the Sponsorship Fee, due {when}.")

    stamp_by = STAMP_BORNE_BY[t["stamp_borne_by"]].lower()
    event = _e(t["event_title"])
    dates = ""
    if t.get("event_start"):
        dates = f" scheduled for {_e(t['event_start'])}" + (f" to {_e(t['event_end'])}" if t.get("event_end") and t["event_end"] != t["event_start"] else "")
    venue = f" at {_e(t['venue'])}" if t.get("venue") else ""

    out = [
        {
            "heading": "Parties",
            "paras": [
                "This Sponsorship Agreement is made on the date of the last electronic signature below between:",
                "(1) " + _party_line("Sponsor", sp) + ";",
                "(2) " + _party_line("Organiser", org) + ".",
            ],
        },
        {
            "heading": "Purpose",
            "paras": [
                f"The Sponsor agrees to sponsor <b>{event}</b>{dates}{venue} (the \"Event\") organised by the Organiser, on the terms below. "
                "The Sponsorship is a commercial arrangement for the promotion of the Sponsor's brand. It is not a donation or a charitable contribution."
            ],
        },
        {
            "heading": "Sponsorship fee",
            "paras": [
                f"The sponsorship fee is <b>{inr(amount)}</b> ({rupees_in_words(amount)}), excluding GST (the \"Fee\").",
            ],
        },
        {"heading": "What the Sponsor receives", "bullets": t["sponsor_benefits"]},
        {"heading": "What the Organiser must deliver", "bullets": t["organizer_deliverables"]},
        {
            "heading": "Payment schedule",
            "paras": [*rows, "Payments are made through the SponsorSetu platform or by bank transfer to the Organiser's verified account, as the platform shows at checkout. Each payment is matched to a tax invoice issued in the Organiser's name."],
        },
        {"heading": "Taxes", "paras": [gst_text, tds_text, "Each party bears its own income tax. The Organiser will keep its GST registration status and details on the platform current."]},
        {
            "heading": "Performance and proof",
            "paras": [
                "The Organiser will carry out the deliverables in good faith and give the Sponsor reasonable proof of performance (photographs, reach reports, "
                "coverage links) within 15 days after the Event. Money paid through the platform's protected payment mode is held until the Sponsor "
                "confirms delivery, or until the platform releases it automatically after the Event unless the Sponsor raises a dispute."
            ],
        },
        {
            "heading": "Brand use",
            "paras": [
                "Each party grants the other a limited, non-exclusive, non-transferable licence to use its name and logo only for the Event and "
                "only as set out in this Agreement, following the other party's brand guidelines. All rights remain with their owners."
            ],
        },
        {
            "heading": "Compliance and representations",
            "paras": [
                "Each party confirms that it is validly constituted in India, has authority to sign, and has given correct PAN and GST details. "
                "The Organiser will not use the Sponsor's name in any political campaign. All promotion will follow applicable law, including the "
                "Cigarettes and Other Tobacco Products Act, 2003, the Promotion and Regulation of Online Gaming Act, 2025 and the ASCI Code for self-regulation of advertising. "
                "Neither party will do anything that breaches anti-corruption law."
            ],
        },
        {
            "heading": "Cancellation and refunds",
            "paras": [
                CANCELLATION_POLICIES[t["cancellation_policy"]] + ".",
                "If the Organiser cancels the Event, materially fails to deliver, or the Event does not take place for a reason within its control, the Sponsor is "
                "entitled to a full refund of amounts paid for undelivered benefits. If the Event is postponed or cancelled by an event outside either party's "
                "reasonable control (force majeure), the parties will first try to move the sponsorship to a new date within 12 months, failing which the Organiser refunds "
                "the amounts paid less documented, non-recoverable costs already spent on the Sponsor's benefits.",
            ],
        },
        {
            "heading": "Confidentiality and personal data",
            "paras": [
                "Each party keeps the other's non-public commercial information confidential for three years after the Event. Any personal data shared "
                "(for example attendee lists) is handled under the Digital Personal Data Protection Act, 2023, only for the agreed purpose, with the notices and consents the law requires."
            ],
        },
        {
            "heading": "Liability",
            "paras": [
                "Neither party is liable for indirect or consequential loss. Except for refund obligations, fraud and breach of confidentiality, each party's total liability "
                "under this Agreement is limited to the Fee. Each party indemnifies the other against third-party claims caused by its own breach of law or of this Agreement."
            ],
        },
        {
            "heading": "Governing law and disputes",
            "paras": [
                "This Agreement is governed by the laws of India, including the Indian Contract Act, 1872. The parties will first try to settle any dispute by discussion for 30 days, "
                "and may then use mediation. Unresolved disputes go to arbitration by a sole arbitrator under the Arbitration and Conciliation Act, 1996, seated in "
                f"{_e(t['jurisdiction_city'])}, in English. Courts at {_e(t['jurisdiction_city'])} have exclusive jurisdiction for interim relief and enforcement."
            ],
        },
        {
            "heading": "Stamp duty",
            "paras": [
                f"Stamp duty on this Agreement is borne by the {stamp_by}, under the stamp law of the state where it is executed. "
                "The party responsible will pay it (e-stamping is available through authorised agencies) and record the certificate number on the platform."
            ],
        },
        {
            "heading": "Electronic signing",
            "paras": [
                "The parties agree to sign this Agreement electronically. Under the Information Technology Act, 2000 (sections 3A and 10A) a contract is not invalid only because it was formed by electronic means. "
                "Each signature is verified by a one-time code sent to the signatory's registered email, and is recorded with the time, IP address and a cryptographic hash of this document. "
                "The Agreement may be signed in counterparts and is complete once both parties have signed."
            ],
        },
    ]
    if t.get("special_terms"):
        out.append({"heading": "Special terms", "paras": [_e(t["special_terms"])]})
    out.append(
        {
            "heading": "General",
            "paras": [
                "This Agreement is the whole agreement on its subject. Changes must be in writing and signed by both parties. If any clause is unenforceable the rest continues. "
                "Notices go to the email addresses on the platform. Neither party may assign this Agreement without the other's written consent."
            ],
        }
    )
    for i, cl in enumerate(out, start=1):
        cl["number"] = i
    return out
