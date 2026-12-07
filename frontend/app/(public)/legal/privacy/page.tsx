import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy policy" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="October 2026">
      <p>This policy explains what personal data SponsorSetu collects and why, under the Digital Personal Data Protection Act, 2023.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account details: name, email, phone, password (stored only as a hash).</li>
        <li>Organisation details: legal name, address, PAN, GSTIN, signatory, registration documents, bank account for payouts.</li>
        <li>Activity: messages, meetings, notes, contracts, signatures (with time and IP address), invoices and payments.</li>
        <li>Technical data: cookies needed to keep you signed in, and basic logs for security.</li>
      </ul>
      <p>PAN and bank account numbers are encrypted in our database and shown masked.</p>
      <h2>Why we use it</h2>
      <p>To run your account, verify who you are, show your profile to other members, create contracts and invoices, process payments, keep tax records, prevent fraud, and meet legal duties. We do not sell personal data. We do not show advertising.</p>
      <h2>Who sees it</h2>
      <p>Other members see your public profile and, once you connect, your chat. Contract parties see each other's PAN and GSTIN, because they are printed on the contract and invoices. Our staff see verification documents only to review them. Service providers such as our email and payment gateway receive only what they need.</p>
      <h2>How long we keep it</h2>
      <p>Tax and contract records are kept for the period the law requires, which is usually eight years. Other data is deleted or anonymised when you close your account.</p>
      <h2>Your rights</h2>
      <ul>
        <li>Download a copy of your data from your profile page.</li>
        <li>Correct your details from your profile page.</li>
        <li>Delete your account. Records we must keep by law are retained and anonymised where possible.</li>
        <li>Withdraw consent or complain to our grievance officer below.</li>
      </ul>
      <h2>Grievance officer</h2>
      <p>Write to the grievance officer named in the footer of this site. We acknowledge within 24 hours and resolve within 15 days. If you are not satisfied you may approach the Data Protection Board of India.</p>
    </LegalPage>
  );
}
