from datetime import date, timedelta

import pytest

from app.services.identity import gstin_checksum_char
from tests.conftest import last_code

PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
LAKH = 100_000 * 100


def gstin_for(pan: str, state: str = "06") -> str:
    body = f"{state}{pan}1Z"
    return body + gstin_checksum_char(body)


SPONSOR_PROFILE = {
    "display_name": "Acme Foods Private Limited",
    "entity_type": "company",
    "city": "Gurugram",
    "state": "06",
    "address": "Sector 44, Gurugram, Haryana",
    "pan": "AAACA1234A",
    "gstin": gstin_for("AAACA1234A"),
    "signatory_name": "Riya Sharma",
    "signatory_designation": "Marketing Director",
    "sectors": ["FMCG and food"],
    "interests": ["Cultural and fest"],
    "listed_in_directory": True,
}
ORGANIZER_PROFILE = {
    "display_name": "Verve Cultural Society",
    "entity_type": "society",
    "city": "Gurugram",
    "state": "06",
    "address": "IILM University, Knowledge Park, Gurugram",
    "pan": "AAAAV1234B",
    "signatory_name": "Mayank Jha",
    "signatory_designation": "President",
    "organizer_kind": "student_club",
    "bank": {"account_name": "Verve Cultural Society", "account_number": "123456789012", "ifsc": "HDFC0001234", "bank_name": "HDFC Bank"},
}


async def verify_profile(api, admin_api, profile):
    await api.put("/profile/me", profile)
    files = {"file": ("pan.png", PNG, "image/png")}
    ids = []
    kinds = ["pan_card"] + (["gst_certificate"] if profile.get("gstin") else [])
    for kind in kinds:
        up = (await api.call("POST", "/uploads", 201, files=files, data={"kind": "verification_doc", "doc_kind": kind})).json()
        ids.append(up["id"])
    await api.post("/profile/me/verification", {"document_ids": ids})
    await admin_api.post(f"/admin/verifications/{api.user['id']}", {"action": "approve"})


@pytest.fixture
async def world(make_user, admin_api):
    sponsor = await make_user("sponsor", "sponsor")
    organizer = await make_user("organizer", "organizer")
    await verify_profile(sponsor, admin_api, SPONSOR_PROFILE)
    await verify_profile(organizer, admin_api, ORGANIZER_PROFILE)
    start = date.today() + timedelta(days=45)
    event = await organizer.post(
        "/events",
        {
            "title": "Verve Fest 2026",
            "description": "A two day cultural festival with 5000 students from across Delhi NCR.",
            "category": "Cultural and fest",
            "start_date": start.isoformat(),
            "end_date": (start + timedelta(days=1)).isoformat(),
            "venue": "IILM Campus",
            "city": "Gurugram",
            "state": "06",
            "expected_footfall": 5000,
            "goal_paise": 5 * LAKH,
            "tiers": [{"name": "Title Sponsor", "amount_paise": LAKH, "slots": 1, "benefits": ["Title naming", "Logo on stage"]}],
        },
        expect=201,
    )
    await organizer.post(f"/events/{event['id']}/publish")
    conn = await sponsor.post("/connections", {"recipient_id": organizer.user["id"], "message": "We love your fest and want to sponsor it.", "event_id": event["id"]}, expect=201)
    await organizer.post(f"/connections/{conn['id']}/accept")
    return {"sponsor": sponsor, "organizer": organizer, "event": event, "conn": conn, "admin": admin_api}


def terms(event, **over):
    base = {
        "event_id": event["id"],
        "tier_id": event["tiers"][0]["id"],
        "amount_paise": LAKH,
        "sponsor_benefits": ["Title naming", "Logo on stage"],
        "organizer_deliverables": ["Display logo on all stage backdrops", "Share post-event report"],
        "installments": [
            {"label": "Advance", "percent": 50, "due_type": "on_signing"},
            {"label": "Balance", "percent": 50, "due_type": "date", "due_date": (date.today() + timedelta(days=20)).isoformat()},
        ],
        "jurisdiction_city": "Gurugram",
    }
    return {**base, **over}


async def sign_both(w, contract_id, preissued=()):
    c = None
    for who in ("sponsor", "organizer"):
        api = w[who]
        if who not in preissued:
            await api.post(f"/contracts/{contract_id}/sign/request-otp")
        name = SPONSOR_PROFILE["signatory_name"] if who == "sponsor" else ORGANIZER_PROFILE["signatory_name"]
        c = await api.post(f"/contracts/{contract_id}/sign", {"code": last_code(api.user["email"]), "typed_name": name, "declaration": True})
    return c


async def test_chat_meeting_notes(world):
    s, o, conn = world["sponsor"], world["organizer"], world["conn"]
    m = await s.post(f"/connections/{conn['id']}/messages", {"body": "Hello! Can we discuss packages?"}, expect=201)
    assert m["sender_id"] == s.user["id"]
    hist = await o.get(f"/connections/{conn['id']}/messages")
    assert [x["body"] for x in hist] == ["Hello! Can we discuss packages?"]
    listing = await o.get("/connections?box=accepted")
    assert listing[0]["unread_count"] == 1
    await o.post(f"/connections/{conn['id']}/read")
    assert (await o.get("/connections?box=accepted"))[0]["unread_count"] == 0

    when = (date.today() + timedelta(days=3)).isoformat() + "T10:00:00+05:30"
    meet = await s.post(f"/connections/{conn['id']}/meetings", {"title": "Package walkthrough", "starts_at": when, "duration_min": 30}, expect=201)
    assert meet["status"] == "proposed" and meet["link"].startswith("https://")
    await s.post(f"/meetings/{meet['id']}/confirm", expect=400)  # proposer cannot confirm
    meet = await o.post(f"/meetings/{meet['id']}/confirm")
    assert meet["status"] == "confirmed"
    ics = await s.get(f"/meetings/{meet['id']}/calendar.ics", expect=None)
    assert "BEGIN:VEVENT" in ics.text

    await s.post(f"/connections/{conn['id']}/notes", {"title": "Private", "body": "budget is flexible", "visibility": "private", "meeting_id": meet["id"]}, expect=201)
    await s.post(f"/connections/{conn['id']}/notes", {"title": "Agreed", "body": "title package 1 lakh", "visibility": "shared", "meeting_id": meet["id"]}, expect=201)
    assert {n["title"] for n in await o.get(f"/connections/{conn['id']}/notes")} == {"Agreed"}
    assert {n["title"] for n in await s.get(f"/connections/{conn['id']}/notes")} == {"Private", "Agreed"}


async def test_full_deal_with_escrow_and_taxes(world):
    s, o, admin, event, conn = world["sponsor"], world["organizer"], world["admin"], world["event"], world["conn"]
    c = await s.post("/contracts", {"connection_id": conn["id"], **terms(event)}, expect=201)
    # Society organiser + company sponsor => reverse charge, TDS at 2%
    assert c["tax"]["gst"]["mode"] == "rcm" and c["tax"]["gst"]["total"] == 18000 * 100
    assert c["tax"]["tds"]["amount"] == 2000 * 100
    assert c["awaiting_me"] is False

    await s.post(f"/contracts/{c['id']}/agree", expect=400)  # proposer cannot self-agree
    await o.post(f"/contracts/{c['id']}/sign/request-otp", expect=400)  # not agreed yet
    c = await o.post(f"/contracts/{c['id']}/agree")
    assert c["status"] == "ready_to_sign" and c["content_hash"]

    await s.post(f"/contracts/{c['id']}/sign/request-otp")
    bad = await s.post(f"/contracts/{c['id']}/sign", {"code": last_code(s.user["email"]), "typed_name": "Someone Else", "declaration": True}, expect=400)
    assert bad["error"]["code"] == "signatory_mismatch"
    await s.post(f"/contracts/{c['id']}/sign", {"code": "000000", "typed_name": "Riya Sharma", "declaration": True}, expect=400)

    c = await sign_both(world, c["id"], preissued=("sponsor",))
    assert c["status"] == "executed" and c["pdf_sha256"]
    assert [i["base_amount_paise"] for i in c["installments"]] == [50000 * 100, 50000 * 100]
    pdf = await s.get(f"/contracts/{c['id']}/pdf", expect=None)
    assert pdf.content[:4] == b"%PDF"
    clauses = (await s.get(f"/contracts/{c['id']}/text"))["clauses"]
    assert any("reverse charge" in " ".join(cl.get("paras", [])) for cl in clauses)

    await s.put(f"/contracts/{c['id']}", terms(event, amount_paise=2 * LAKH), expect=400)  # locked after signing

    inst = c["installments"][0]
    await o.post(f"/contracts/{c['id']}/installments/{inst['id']}/checkout", expect=403)
    co = await s.post(f"/contracts/{c['id']}/installments/{inst['id']}/checkout")
    # 50,000 base, RCM so the invoice has no GST; TDS 2% = 1,000 -> pay 49,000
    assert co["payment"]["amount_paise"] == 49000 * 100
    assert co["invoice"]["number"].startswith("INV/")
    inv_pdf = await o.get(f"/invoices/{co['invoice']['id']}/pdf", expect=None)
    assert inv_pdf.content[:4] == b"%PDF"
    paid = await s.post(f"/payments/{co['payment']['id']}/mock-capture")
    assert paid["status"] == "captured"
    c = await s.get(f"/contracts/{c['id']}")
    assert c["installments"][0]["status"] == "held"

    tds = await s.post(f"/payments/{paid['id']}/tds", {"bsr_code": "0510308", "challan_serial": "00123", "deposited_on": date.today().isoformat(), "amount_paise": 1000 * 100})
    assert tds["tds_deposit"]["matches_expected"] is True

    inst2 = c["installments"][1]
    co2 = await s.post(f"/contracts/{c['id']}/installments/{inst2['id']}/checkout")
    await s.post(f"/payments/{co2['payment']['id']}/mock-capture")
    await o.post(f"/contracts/{c['id']}/delivery", {"note": "Logos displayed on all backdrops. Report attached."})
    await s.post(f"/contracts/{c['id']}/dispute", {"reason": "Logo was not on the main stage"})
    await s.post(f"/contracts/{c['id']}/release", expect=400)
    await admin.post(f"/admin/contracts/{c['id']}/dispute", {"action": "release", "note": "Photos show logo present"})
    pays = (await admin.get("/admin/payments?settlement=released"))["items"]
    assert len(pays) == 2 and pays[0]["organizer_bank"]["ifsc"] == "HDFC0001234"
    for p in pays:
        await admin.post(f"/admin/payments/{p['id']}/payout", {"utr": "UTR1234567890"})
    c = await s.get(f"/contracts/{c['id']}")
    assert c["status"] == "completed"
    await s.post(f"/contracts/{c['id']}/review", {"rating": 5, "comment": "Smooth"})
    prof = await s.get(f"/profiles/{o.user['id']}")
    assert prof["rating_avg"] == 5.0 and prof["completed_deals"] == 1


async def test_offline_bank_transfer_and_forward_gst(world, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "payment_provider", "offline_only")
    s, o, event, conn, admin = world["sponsor"], world["organizer"], world["event"], world["conn"], world["admin"]
    # A Section 8 company is a body corporate, so it charges GST itself (no reverse charge)
    await o.put("/profile/me", {**ORGANIZER_PROFILE, "entity_type": "section8_company", "pan": "AAACV1234B", "gstin": gstin_for("AAACV1234B")})
    files = {"file": ("pan.png", PNG, "image/png")}
    pan = (await o.call("POST", "/uploads", 201, files=files, data={"kind": "verification_doc", "doc_kind": "pan_card"})).json()
    gst = (await o.call("POST", "/uploads", 201, files=files, data={"kind": "verification_doc", "doc_kind": "gst_certificate"})).json()
    await o.post("/profile/me/verification", {"document_ids": [pan["id"], gst["id"]]})
    await admin.post(f"/admin/verifications/{o.user['id']}", {"action": "approve"})

    c = await o.post("/contracts", {"connection_id": conn["id"], **terms(event, installments=[{"label": "Full payment", "percent": 100}])}, expect=201)
    assert c["tax"]["gst"]["mode"] == "forward"
    assert c["tax"]["invoice_total"] == LAKH + 18000 * 100
    await s.post(f"/contracts/{c['id']}/agree")
    c = await sign_both(world, c["id"])
    inst = c["installments"][0]
    co = await s.post(f"/contracts/{c['id']}/installments/{inst['id']}/checkout")
    assert co["provider_payload"]["bank"]["account_number"] == "123456789012"
    assert co["payment"]["amount_paise"] == 116000 * 100  # 1,18,000 invoice - 2,000 TDS
    pid = co["payment"]["id"]
    await s.post(f"/payments/{pid}/offline-proof", {"utr": "SBIN123456", "paid_on": date.today().isoformat()})
    await s.post(f"/payments/{pid}/offline-confirm", expect=403)
    p = await o.post(f"/payments/{pid}/offline-confirm")
    assert p["status"] == "paid"
    c = await s.get(f"/contracts/{c['id']}")
    assert c["status"] == "completed"


async def test_platform_fee_adds_gst_on_fee(world, monkeypatch):
    from decimal import Decimal

    from app.core.config import settings

    monkeypatch.setattr(settings, "platform_fee_percent", Decimal("3"))
    s, o, event, conn = world["sponsor"], world["organizer"], world["event"], world["conn"]
    c = await s.post("/contracts", {"connection_id": conn["id"], **terms(event, installments=[{"label": "Full", "percent": 100}])}, expect=201)
    await o.post(f"/contracts/{c['id']}/agree")
    c = await sign_both(world, c["id"])
    co = await s.post(f"/contracts/{c['id']}/installments/{c['installments'][0]['id']}/checkout")
    p = co["payment"]
    assert p["fee_paise"] == 3000 * 100 and p["fee_gst_paise"] == 540 * 100
    assert p["net_to_organizer_paise"] == p["amount_paise"] - 3540 * 100


async def test_cancellation_after_signing_needs_consent(world):
    s, o, event, conn = world["sponsor"], world["organizer"], world["event"], world["conn"]
    c = await s.post("/contracts", {"connection_id": conn["id"], **terms(event)}, expect=201)
    await o.post(f"/contracts/{c['id']}/agree")
    c = await sign_both(world, c["id"])
    c = await s.post(f"/contracts/{c['id']}/cancel", {"reason": "Our budget was cut this quarter"})
    assert c["status"] == "executed" and c["cancellation"]["status"] == "requested"
    assert c["cancellation"]["suggested_refund_percent"] == 100  # 45 days out on the standard policy
    await s.post(f"/contracts/{c['id']}/cancel/accept", expect=400)
    c = await o.post(f"/contracts/{c['id']}/cancel/accept")
    assert c["status"] == "cancelled"


async def test_access_control(world, make_user):
    outsider = await make_user("outsider", "sponsor")
    c = await world["sponsor"].post("/contracts", {"connection_id": world["conn"]["id"], **terms(world["event"])}, expect=201)
    await outsider.get(f"/contracts/{c['id']}", expect=404)
    await outsider.get(f"/connections/{world['conn']['id']}/messages", expect=404)
    await outsider.post(f"/connections/{world['conn']['id']}/messages", {"body": "hi"}, expect=404)
    await outsider.get("/admin/stats", expect=403)


async def test_public_tax_calculator_and_health(app):
    import httpx

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as c:
        body = {"amount_paise": LAKH, "sponsor_entity_type": "company", "sponsor_state": "06", "organizer_entity_type": "trust", "organizer_state": "07", "organizer_gst_registered": False}
        r = await c.post("/public/tax-calculator", json=body)
        assert r.status_code == 200 and r.json()["gst"]["mode"] == "rcm" and r.json()["gst"]["igst"] == 18000 * 100
        assert (await c.get("/health")).json() == {"status": "ok"}
        assert "states" in (await c.get("/meta")).json()



async def test_refund_cap_and_no_revival_after_refund(world):
    from app.core.utils import oid
    from app.db.mongo import get_db
    from app.services import payments as pay_svc

    s, o, admin, event, conn = world["sponsor"], world["organizer"], world["admin"], world["event"], world["conn"]
    c = await s.post("/contracts", {"connection_id": conn["id"], **terms(event)}, expect=201)
    await o.post(f"/contracts/{c['id']}/agree")
    c = await sign_both(world, c["id"], preissued=())
    inst = c["installments"][0]
    co = await s.post(f"/contracts/{c['id']}/installments/{inst['id']}/checkout")
    pid = co["payment"]["id"]
    await s.post(f"/payments/{pid}/mock-capture")
    total = co["payment"]["amount_paise"]

    part = int(total * 0.6)
    await admin.post(f"/admin/payments/{pid}/refund", {"amount_paise": part, "note": "Partial goodwill refund"})
    over = await admin.post(f"/admin/payments/{pid}/refund", {"amount_paise": part, "note": "Second partial refund"}, expect=400)
    assert over["error"]["code"] == "refund_too_large"
    await admin.post(f"/admin/payments/{pid}/refund", {"note": "Refund the rest"})
    doc = await get_db().payments.find_one({"_id": oid(pid)})
    assert doc["status"] == "refunded" and doc["refunded_paise"] == total

    # A replayed gateway callback must not bring a refunded payment back to life.
    again = await pay_svc._mark_paid(doc, offline=False, provider_payment_id="replay")
    assert again["status"] == "refunded"
    # And a refunded installment cannot be paid again.
    await s.post(f"/contracts/{c['id']}/installments/{inst['id']}/checkout", expect=409)
