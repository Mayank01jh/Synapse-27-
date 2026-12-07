export type Role = "sponsor" | "organizer" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  phone?: string | null;
  email_verified: boolean;
  created_at: string;
  profile_complete: boolean;
  verification_status: "unverified" | "pending" | "verified" | "rejected";
}

export interface Meta {
  app_name: string;
  entity_types: Record<string, string>;
  organizer_kinds: Record<string, string>;
  event_categories: string[];
  sponsor_sectors: string[];
  states: Record<string, string>;
  cancellation_policies: Record<string, string>;
  stamp_borne_by: Record<string, string>;
  payment_provider: "offline_only" | "mock" | "razorpay";
  platform_fee_percent: string;
  auto_release_days: number;
  gst_rate_percent: string;
  terms_version: string;
  grievance_officer: { name: string; email: string };
  company_legal_name: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export interface VerificationInfo {
  status: User["verification_status"];
  submitted_at?: string | null;
  reviewed_at?: string | null;
  reason?: string | null;
  documents: { id: string; kind: string; filename: string; uploaded_at: string }[];
  checks: Record<string, boolean>;
}

export interface Profile {
  user_id: string;
  kind: string;
  display_name: string;
  brand_name?: string | null;
  entity_type: string;
  tagline?: string | null;
  about?: string | null;
  website?: string | null;
  city: string;
  state: string;
  address: string;
  pan_masked: string;
  gstin?: string | null;
  signatory_name: string;
  signatory_designation: string;
  logo_upload_id?: string | null;
  instagram?: string | null;
  linkedin?: string | null;
  listed_in_directory: boolean;
  sectors: string[];
  interests: string[];
  budget_min_paise?: number | null;
  budget_max_paise?: number | null;
  show_budget: boolean;
  tax_audit_applicable: boolean;
  organizer_kind?: string | null;
  track_record?: string | null;
  audience_reach?: number | null;
  bank_masked?: { account_name: string; account_number: string; ifsc: string; bank_name: string } | null;
  lower_tds?: { certificate_no: string; rate_percent: number; valid_till: string } | null;
  verification: VerificationInfo;
  complete: boolean;
  missing: string[];
}

export interface PublicProfile {
  user_id: string;
  kind: "sponsor" | "organizer";
  display_name: string;
  brand_name?: string | null;
  entity_type: string;
  entity_label: string;
  tagline?: string | null;
  about?: string | null;
  website?: string | null;
  city: string;
  state_name: string;
  logo_upload_id?: string | null;
  instagram?: string | null;
  linkedin?: string | null;
  sectors: string[];
  interests: string[];
  budget_min_paise?: number | null;
  budget_max_paise?: number | null;
  organizer_kind?: string | null;
  track_record?: string | null;
  audience_reach?: number | null;
  verified: boolean;
  events_count: number;
  rating_avg?: number | null;
  rating_count: number;
  completed_deals: number;
  member_since?: string | null;
  connection_status?: string | null;
  connection_id?: string | null;
}

export interface Tier {
  id?: string;
  name: string;
  amount_paise: number;
  slots: number;
  slots_taken?: number;
  slots_left?: number;
  benefits: string[];
}

export interface EventItem {
  id: string;
  organizer_id: string;
  organizer?: { user_id: string; name: string; brand_name?: string | null; verified: boolean; city: string; logo_upload_id?: string | null; entity_type: string };
  title: string;
  tagline?: string | null;
  description: string;
  category: string;
  format: string;
  start_date: string;
  end_date: string;
  venue: string;
  city: string;
  state: string;
  expected_footfall: number;
  audience?: string | null;
  past_editions?: string | null;
  online_reach?: number | null;
  goal_paise: number;
  raised_paise: number;
  sponsors_count: number;
  tiers: Tier[];
  cover_upload_id?: string | null;
  brochure_upload_id?: string | null;
  sponsorship_deadline?: string | null;
  tags: string[];
  website?: string | null;
  status: string;
  saved: boolean;
  views: number;
}

export interface PartyBrief {
  user_id: string;
  name: string;
  brand_name?: string | null;
  kind: string;
  entity_type: string;
  entity_label: string;
  city: string;
  logo_upload_id?: string | null;
  verified: boolean;
}

export interface Connection {
  id: string;
  status: "pending" | "accepted" | "declined" | "withdrawn" | "blocked";
  direction: "incoming" | "outgoing";
  requester_id: string;
  recipient_id: string;
  message: string;
  event?: { id: string; title: string } | null;
  other: PartyBrief;
  created_at: string;
  responded_at?: string | null;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  unread_count: number;
  blocked_by_me: boolean;
}

export interface Message {
  id: string;
  connection_id: string;
  sender_id: string;
  body: string;
  attachment?: { id: string; filename: string; content_type: string; size: number } | null;
  created_at: string;
  read_at?: string | null;
}

export interface Meeting {
  id: string;
  connection_id: string;
  title: string;
  agenda?: string | null;
  starts_at: string;
  ends_at: string;
  duration_min: number;
  mode: "video" | "in_person" | "phone";
  location?: string | null;
  link?: string | null;
  status: "proposed" | "confirmed" | "declined" | "cancelled" | "completed";
  proposed_by: string;
  other?: PartyBrief | null;
}

export interface Note {
  id: string;
  connection_id: string;
  meeting_id?: string | null;
  author_id: string;
  mine: boolean;
  title: string;
  body: string;
  visibility: "private" | "shared";
  updated_at: string;
}

export interface TaxResult {
  amount: number;
  gst: {
    mode: "forward" | "rcm" | "none";
    rate_percent: string;
    supply_type: string;
    place_of_supply_name: string;
    cgst: number;
    sgst: number;
    igst: number;
    total: number;
    sac: string;
  };
  tds: { applies: boolean; rate_percent: string; amount: number; reference: string };
  invoice_total: number;
  payable_to_organizer: number;
  paid_to_government_by_sponsor: number;
  sponsor_total_outlay: number;
  notes: string[];
  warnings: string[];
}

export interface Installment {
  id: string;
  label: string;
  percent: number;
  base_amount_paise: number;
  due_date?: string | null;
  status: "scheduled" | "invoiced" | "awaiting_confirmation" | "held" | "released" | "settled" | "refunded";
  invoice_id?: string | null;
  payment_id?: string | null;
}

export interface Signature {
  user_id: string;
  signatory_name: string;
  designation: string;
  signed_at: string;
  ip?: string | null;
  method: string;
  otp_sent_to: string;
  content_hash: string;
}

export interface ContractTerms {
  title: string;
  event_title: string;
  event_start?: string | null;
  event_end?: string | null;
  venue?: string | null;
  amount_paise: number;
  sponsor_benefits: string[];
  organizer_deliverables: string[];
  installments: { id: string; label: string; percent: number; due_type: "on_signing" | "date"; due_date?: string | null }[];
  cancellation_policy: string;
  stamp_borne_by: string;
  jurisdiction_city: string;
  special_terms?: string | null;
}

export interface ContractParty {
  user_id: string;
  name: string;
  brand_name?: string | null;
  entity_type: string;
  pan: string;
  gstin?: string | null;
  address: string;
  city: string;
  state_name: string;
  signatory_name: string;
  signatory_designation: string;
}

export interface Contract {
  id: string;
  number: string;
  connection_id: string;
  event_id?: string | null;
  tier_id?: string | null;
  sponsor_id: string;
  organizer_id: string;
  created_by: string;
  status: "pending_review" | "ready_to_sign" | "partially_signed" | "executed" | "completed" | "declined" | "cancelled";
  revision: number;
  my_role: "sponsor" | "organizer" | "admin";
  awaiting_me: boolean;
  terms: ContractTerms;
  parties: { sponsor: ContractParty; organizer: ContractParty };
  tax: TaxResult;
  agreed_by: string[];
  content_hash?: string | null;
  signatures: { sponsor: Signature | null; organizer: Signature | null };
  installments: Installment[];
  stamp?: { certificate_no: string; state: string; amount_paise: number } | null;
  escrow: {
    delivery?: { note: string; submitted_at: string };
    dispute?: { status: string; reason: string; note?: string };
    released_at?: string;
  };
  cancellation?: { status: string; requested_by: string; requested_by_role: string; reason: string; suggested_refund_percent: number } | null;
  executed_at?: string | null;
  pdf_sha256?: string | null;
  history: { at: string; by?: string | null; action: string; note: string }[];
  reviewed_by_me: boolean;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  contract_id: string;
  installment_id: string;
  invoice_id: string;
  provider: string;
  amount_paise: number;
  status: string;
  settlement?: string;
  fee_paise: number;
  fee_gst_paise: number;
  net_to_organizer_paise: number;
  created_at: string;
  invoice_number?: string | null;
  contract_number?: string | null;
  offline?: { utr: string; paid_on: string };
  reject_reason?: string;
  tds_deposit?: { bsr_code: string; challan_serial: string; deposited_on: string; amount_paise: number; matches_expected: boolean };
  rcm_gst?: { reference: string; paid_on: string; amount_paise: number };
  payout?: { status: string; utr?: string; amount_paise: number };
  refund?: { amount_paise: number; note: string };
}

export interface Invoice {
  id: string;
  number: string;
  contract_id: string;
  description: string;
  taxable_value: number;
  tax: TaxResult;
  status: string;
  issued_at: string;
  supplier_name: string;
  recipient_name: string;
}

export interface Notification {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  created_at: string;
}

export interface Overview {
  pending_requests: number;
  connections: number;
  unread_messages: number;
  contracts_awaiting_me: number;
  contracts_active: number;
  upcoming_meetings: number;
}
