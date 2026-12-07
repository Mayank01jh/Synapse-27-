import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "How tax and legal rules are handled" };

export default function Compliance() {
  return (
    <LegalPage title="How tax and legal rules are handled" updated="October 2026">
      <p>A short guide to what the platform works out for you, and what you still do yourself. It is not tax or legal advice.</p>
      <h2>GST on sponsorship</h2>
      <ul>
        <li>Sponsorship is a supply of service, taxed at 18% (SAC 998397 style advertising and promotion services).</li>
        <li>If the organiser is registered under GST, GST is added on their invoice: CGST and SGST inside one state, IGST across states.</li>
        <li>If an unregistered organiser such as a society or trust sponsored by a company, reverse charge may apply, and the sponsor pays GST directly. The platform marks which case applies and records the sponsor's payment reference.</li>
        <li>Charitable and educational bodies may have exemptions. Check your own position.</li>
      </ul>
      <h2>TDS</h2>
      <p>Companies, firms, trusts and others who must deduct tax withhold it from sponsorship payments at the rate that applies. Individuals and HUFs only do so if their accounts are subject to tax audit. The platform shows the amount, and the sponsor records the challan (BSR code and serial) after depositing it. Organisers with a lower-deduction certificate add it to their profile.</p>
      <h2>Stamp duty</h2>
      <p>Stamp duty is a state subject. The contract says who bears it. Buy e-stamp paper from the authorised portal for the state and record the certificate on the contract.</p>
      <h2>Electronic signatures</h2>
      <p>Signatures use an email one-time code, typed name and declaration under sections 3A and 10A of the IT Act, 2000. The signed PDF carries a certificate page with the time, IP address and a SHA-256 fingerprint of the exact text.</p>
      <h2>Payment handling</h2>
      <p>Bank transfers are confirmed by the organiser against the UTR. Gateway payments are verified by signature. Payouts of released money are made by the platform team and recorded with the bank UTR. Rules for holding customer money are set by the Reserve Bank of India; the operator should confirm its set-up with a lawyer before holding funds at scale.</p>
      <h2>Prohibited categories</h2>
      <p>Tobacco and nicotine, betting and gambling, real-money online games, and other unlawful or misleading promotions are not allowed. Advertising rules such as those from ASCI also apply to your brand material.</p>
      <h2>Foreign contributions</h2>
      <p>If you accept money from outside India, FCRA and FEMA may apply. The platform does not handle foreign payments.</p>
    </LegalPage>
  );
}
