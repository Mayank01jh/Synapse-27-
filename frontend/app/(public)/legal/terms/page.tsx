import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms of use" };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="October 2026">
      <p>SponsorSetu helps sponsors and event organisers find each other, talk, agree a sponsorship contract and pay. By creating an account you accept these terms.</p>
      <h2>Who can use it</h2>
      <p>Businesses, institutions, organisations and individuals who are at least 18 and legally able to contract in India. You must give true legal details. We may verify your PAN, GSTIN and registration documents, and you cannot sign or pay until you are verified.</p>
      <h2>What we do and do not do</h2>
      <ul>
        <li>We are a marketplace and workflow tool. The sponsorship contract is between the sponsor and the organiser.</li>
        <li>We do not guarantee that any event happens, that a sponsor pays, or that benefits are delivered as promised.</li>
        <li>We do not give legal, tax or accounting advice. Tax figures shown are worked out from the details you gave and the rules as we understand them. Confirm them with a chartered accountant.</li>
      </ul>
      <h2>Contracts and e-signatures</h2>
      <p>Contracts are signed electronically with a one-time code sent to your verified email, your typed name and a declaration. Under the Information Technology Act, 2000, such signatures are valid for most commercial agreements. Some states require stamp duty for an agreement to be admissible in court. The contract says who bears it, and you record the stamp certificate on the platform.</p>
      <h2>Payments</h2>
      <p>Sponsors pay the amount in the invoice. Depending on the deal, GST is added to the invoice or paid by the sponsor directly to the government under reverse charge, and TDS may be deducted. Where the payment is made through the platform, money is held until the sponsor confirms delivery or the automatic release date passes without a dispute. Disputes are reviewed by our team, whose decision on the held money is final on the platform; either side can still go to court.</p>
      <h2>Prohibited sponsorships</h2>
      <p>You may not list or sponsor events that promote tobacco or nicotine products, alcohol where advertising is banned, betting, gambling or real-money online games, unlawful products or services, or anything misleading or hateful. We may remove listings and suspend accounts that break these rules.</p>
      <h2>Your conduct</h2>
      <p>Do not impersonate others, upload false documents, harass other members, take deals off the platform to avoid fees we charge, or try to break or probe the service.</p>
      <h2>Suspension and closing your account</h2>
      <p>We can suspend accounts that put others at risk. You can delete your account any time from your data settings, but we must keep contracts, invoices and tax records for the period the law requires.</p>
      <h2>Liability</h2>
      <p>To the extent the law allows, our liability is limited to the fees we received from you for the transaction in question. Nothing limits liability that cannot be limited by law.</p>
      <h2>Governing law and grievances</h2>
      <p>These terms are governed by the laws of India. Courts at the city named in our company details have jurisdiction. Write to our grievance officer from the <a href="/legal/privacy">privacy page</a>; we acknowledge within 24 hours and resolve within 15 days.</p>
    </LegalPage>
  );
}
