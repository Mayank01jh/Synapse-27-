# Compliance notes

Engineering notes on how Indian rules are implemented. Not legal or tax advice; have a CA and a lawyer confirm each point for your own situation.

## GST
- Sponsorship is a supply of advertising and promotion services, rate 18%, SAC 998397 (`GST_RATE_PERCENT`, `SPONSORSHIP_SAC`).
- Registered organiser: forward charge. Intra-state supplies split into CGST and SGST, inter-state use IGST. Place of supply is the recipient's state.
- Unregistered organiser: reverse charge (s.9(3) CGST Act, Notification 13/2017-CT(Rate) as amended, incl. 07/2025) applies where the sponsor is a registered business. The invoice carries no GST; the sponsor pays it and records the reference (`/payments/{id}/rcm`).
- Where neither applies, no GST. The tax result for every pair of parties is computed in `backend/app/services/tax.py` and shown before signing.
- Not implemented: RCM payment vouchers, TCS under s.52 (relevant only if the platform collects money as an e-commerce operator), e-invoicing (IRN) for organisers above the threshold.

## TDS
- Section 393 of the Income-tax Act, 2025 (successor to s.194C/194J-style deductions). Rates and thresholds are configurable (`TDS_*`).
- Individuals and HUFs deduct only if subject to tax audit (`tax_audit_applicable`).
- Lower-deduction certificates are stored on the organiser profile and applied while valid.
- The sponsor records challan BSR code, serial and amount; the platform flags a mismatch with the expected amount. Form 26Q filing and Form 16A issue stay with the deductor.

## Electronic signature
- IT Act 2000 ss.3A and 10A. Signing needs an email OTP, typed legal name of the authorised signatory and an explicit declaration. The record stores IP, user agent, UTC time and the SHA-256 of the contract text. The executed PDF and its hash are stored.
- Contracts are immutable after `ready_to_sign`; any revision restarts review.
- Not Aadhaar eSign. Add a licensed ASP integration if you need it.

## Stamp duty
- State subject. The contract states who bears it; the e-stamp certificate number, state and amount are recorded after signing.

## Payments and money handling
- Integer paise throughout. Invoices numbered per organiser per financial year.
- In `offline_only` the platform never touches funds. Gateway modes hold funds until release; RBI Payment Aggregator rules may apply to that arrangement.

## DPDP Act 2023
- Consent captured with terms version at signup, data export (`/auth/me/export`), deletion with anonymisation (`/auth/me/delete`), PAN and bank numbers encrypted at rest (Fernet), masked in responses.
- Retention: tax and contract records are kept; configure the period to your counsel's advice.
- Grievance officer name and email are set in env and shown in the footer.

## IT Rules 2021
- Report endpoint (`POST /reports`) and admin queue. Acknowledge within 24 hours and resolve within 15 days.

## Prohibited sponsorship
- Contract text and terms exclude tobacco and nicotine (COTPA), betting, gambling and real-money gaming (Promotion and Regulation of Online Gaming Act, 2025) and ASCI-restricted claims.
