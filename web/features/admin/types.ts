export type Activity = {
  id: string;
  occurred_at: string;
  action: string;
  business_name?: string | null;
  organisation_id?: string | null;
};
export type Overview = {
  as_of: string;
  period_start: string;
  registrations: number;
  previous_registrations: number;
  businesses: number;
  active_businesses: number;
  inactive_businesses: number;
  outlets: number;
  loyalty_customers: number;
  pending_reviews: number;
  open_enquiries: number;
  simulated_plans: number;
  revenue_status: "not_connected";
  activity: Activity[];
};
export type BusinessRow = {
  id: string;
  name: string;
  created_at: string;
  active: boolean;
  legal_name: string | null;
  review_status: string;
  outlets: number;
  staff_count: number;
  simulated_plan_status: string | null;
};
export type BusinessDirectory = { as_of: string; items: BusinessRow[]; next: { at: string; id: string } | null };
export type BusinessDetail = {
  as_of: string;
  id: string;
  name: string;
  created_at: string;
  active: boolean;
  profile: {
    legal_name: string;
    contact_email: string;
    contact_phone: string | null;
    gstin: string | null;
    address: string | null;
    updated_at: string;
    gstin_format_only: true;
  } | null;
  review: { status: string; notes: string | null; updated_at: string } | null;
  owner_contacts: string[];
  outlets: { id: string; name: string; active: boolean }[];
  outlet_count: number;
  staff_count: number;
  loyalty_customers: number;
  simulation_enabled: boolean;
  subscription: {
    plan_code: string;
    plan_name: string;
    status: string;
    amount_paise: number;
    started_at: string;
    current_period_end: string;
    is_simulation: true;
  } | null;
  purchases: {
    id: string;
    plan_name: string;
    amount_paise: number;
    currency: string;
    status: string;
    is_simulation: true;
    created_at: string;
  }[];
  activity: Activity[];
};
export type InboxEnquiry = {
  id: string;
  reference: string;
  name: string;
  email: string;
  cafe_name: string | null;
  phone: string | null;
  topic: string;
  message: string;
  status: string;
  status_note: string | null;
  created_at: string;
};
export type InboxBusiness = {
  id: string;
  name: string;
  owners: string[];
  simulation_enabled: boolean;
  profile: { legal_name: string; contact_email: string; contact_phone: string | null; address: string | null; gstin: string | null; updated_at: string } | null;
  review: { notes: string | null; status: string } | null;
  subscription: { status: string; plan_code: string; current_period_end: string } | null;
  purchases: { id: string; created_at: string; plan_name: string; amount_paise: number }[];
};
export type InboxData = {
  businesses: InboxBusiness[];
  enquiries: InboxEnquiry[];
  audit: { id: string; action: string; created_at: string }[];
};
