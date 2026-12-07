import Link from "next/link";
import { EventRow } from "@/components/event-card";
import { TaxCalculator } from "@/components/tax-calculator";
import { LinkButton } from "@/components/ui";
import { serverGet } from "@/lib/server-api";
import type { EventItem, Page } from "@/lib/types";

const steps = [
  ["Connect", "Send a request with a short note. Chat opens once it is accepted."],
  ["Talk and meet", "Chat, book a video call and keep shared notes in one place."],
  ["Agree and sign", "Both sides review the terms, then sign online with a code sent to their email."],
  ["Pay", "The invoice carries the right GST. TDS is worked out. Money is held safely or sent by bank transfer."],
  ["Deliver and release", "The organiser shares proof. The sponsor confirms, and the money is released."],
];

const rules: [string, string][] = [
  ["GST on sponsorship, 18%", "Shown as CGST and SGST within a state, IGST across states. Reverse charge is applied when the law puts GST on the sponsor."],
  ["TDS on payments", "Rate and thresholds applied for you. Sponsors record the challan and Form 16A against each payment."],
  ["Verified on both sides", "PAN and GSTIN are checked for format and matched to uploaded documents by our team before anyone can sign or pay."],
  ["Contracts you can rely on", "Signed with an email code, stamped with time and IP, fingerprinted so changes show. Stamp duty is tracked."],
  ["Your data, your control", "Consent is recorded. You can download or delete your data under the Digital Personal Data Protection Act."],
];

export default async function Home() {
  const data = await serverGet<Page<EventItem>>("/events", { page_size: "4" });
  const events = data?.items ?? [];

  return (
    <>
      <section className="border-b border-line">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-16">
          <div className="max-w-3xl">
            <h1 className="display settle text-[40px] font-extrabold leading-[1.02] sm:text-[64px]">
              Find the sponsor. Sign the deal. Pay the right tax.
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">
              Colleges, clubs, NGOs and community leaders list their events. Verified brands sponsor them. Contracts are signed online and every payment shows exactly who owes what in GST and TDS.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <LinkButton href="/register?role=organizer" size="lg">
                List an event
              </LinkButton>
              <LinkButton href="/register?role=sponsor" size="lg" variant="secondary">
                Sponsor an event
              </LinkButton>
            </div>
          </div>
          <div id="tax" className="mt-14 scroll-mt-24">
            <h2 className="display text-2xl font-bold sm:text-3xl">See a deal before you make one</h2>
            <p className="mb-6 mt-1 max-w-2xl text-[15px] text-ink-2">Choose who is sponsoring and who is organising. The slip updates as you change anything.</p>
            <TaxCalculator />
          </div>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16 sm:px-6">
        <h2 className="display max-w-xl text-3xl font-bold sm:text-4xl">How a deal moves</h2>
        <ol className="mt-8 grid gap-0 border-t border-ink md:grid-cols-5">
          {steps.map(([title, text], i) => (
            <li key={title} className="border-b border-line py-5 md:border-b-0 md:border-r md:px-4 md:first:pl-0 md:last:border-r-0">
              <span className="display num text-sm font-bold text-ink-3">Step {i + 1}</span>
              <h3 className="mt-1 text-lg font-bold">{title}</h3>
              <p className="mt-1.5 text-[15px] leading-relaxed text-ink-2">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 md:grid-cols-2">
          <div>
            <h2 className="display text-3xl font-bold">For organisers</h2>
            <ul className="mt-5 space-y-3 text-[16px] leading-relaxed text-ink-2">
              <li>List your event with packages, reach and past editions, so sponsors can judge it quickly.</li>
              <li>Browse verified brands and send a request to the ones that fit your audience.</li>
              <li>Get a signed contract and a proper tax invoice without hiring anyone to draft them.</li>
              <li>Receive money in your verified bank account, with every deduction explained.</li>
            </ul>
            <div className="mt-6">
              <LinkButton href="/register?role=organizer">Create an organiser account</LinkButton>
            </div>
          </div>
          <div>
            <h2 className="display text-3xl font-bold">For sponsors</h2>
            <ul className="mt-5 space-y-3 text-[16px] leading-relaxed text-ink-2">
              <li>Find events by city, category, footfall and package price.</li>
              <li>Deal only with organisers whose PAN, GSTIN and documents were checked.</li>
              <li>Know your GST, input credit and TDS position before you commit.</li>
              <li>Pay in stages. Money is held until the organiser delivers what was promised.</li>
            </ul>
            <div className="mt-6">
              <LinkButton href="/register?role=sponsor" variant="secondary">
                Create a sponsor account
              </LinkButton>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="display text-3xl font-bold sm:text-4xl">Made for how India actually does sponsorship</h2>
        <dl className="mt-8 grid gap-x-12 gap-y-6 md:grid-cols-2">
          {rules.map(([k, v]) => (
            <div key={k} className="border-t border-ink pt-3">
              <dt className="text-lg font-bold">{k}</dt>
              <dd className="mt-1 text-[15px] leading-relaxed text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-2 flex items-end justify-between gap-4">
          <h2 className="display text-3xl font-bold">Open for sponsorship</h2>
          <Link href="/events" className="text-[15px] font-semibold underline underline-offset-4">
            See all events
          </Link>
        </div>
        {events.length ? (
          <ul className="border-t border-ink">{events.map((e) => <EventRow key={e.id} ev={e} />)}</ul>
        ) : (
          <p className="hatch rounded-lg border border-dashed border-line px-6 py-10 text-center text-ink-2">
            No events are listed yet. Organisers who list first get the sponsors&apos; full attention.
          </p>
        )}
      </section>
    </>
  );
}
