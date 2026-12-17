import { Client } from "pg";

// Keep this operator check local. No connection strings or tenant records in output.
const db = new Client({
  host: "127.0.0.1",
  port: 54322,
  database: "postgres",
  user: "postgres",
  password: "postgres",
  connectionTimeoutMillis: 5000,
  options: "-c default_transaction_read_only=on -c statement_timeout=30000",
  ssl: false,
});

// Compare each original posting and each compensating entry independently.
// A missing pair would otherwise disappear when adding the signed deltas.
const assertions = `
with sales as (
  select s.*, r.id as reversal, r.actor_id as reversed_by,
         r.recorded_at as reversed_at,
         min(s.recorded_at) over (partition by s.organisation_id,s.receipt_id) as first_sale
  from public.loyalty_sales s
  left join public.loyalty_reversals r
    on r.organisation_id=s.organisation_id and r.sale_id=s.id
), postings as (
  select s.organisation_id, s.id as sale_id, s.customer_id, p.*
  from sales s
  cross join lateral (values
    ('earned',s.earned_points,s.actor_id),
    ('redeemed',-s.redeemed_points,s.actor_id),
    ('earn_reversed',case when s.reversal is not null then -s.earned_points end,s.reversed_by),
    ('redemption_returned',case when s.reversal is not null then s.redeemed_points end,s.reversed_by)
  ) p(event,expected,actor)
  where p.expected <> 0
), totals as (
  select organisation_id,customer_id,
         sum(delta) filter (where available_on <= (statement_timestamp() at time zone 'Asia/Kolkata')::date) as mature,
         sum(delta) filter (where available_on > (statement_timestamp() at time zone 'Asia/Kolkata')::date) as pending
  from public.loyalty_ledger group by organisation_id,customer_id
), holds as (
  select r.organisation_id,r.customer_id,sum(v.cost) as reserved
  from cafe_private.reward_requests r
  join public.loyalty_reward_versions v on v.organisation_id=r.organisation_id and v.id=r.reward_version
  where r.status='approved' group by r.organisation_id,r.customer_id
), balances as (
  select c.organisation_id,c.id,a.customer_id,
         coalesce(t.mature,0)-coalesce(h.reserved,0) as available,
         coalesce(t.pending,0) as pending, coalesce(h.reserved,0) as reserved
  from public.customers c
  left join public.loyalty_accounts a on a.organisation_id=c.organisation_id and a.customer_id=c.id
  left join totals t on t.organisation_id=c.organisation_id and t.customer_id=c.id
  left join holds h on h.organisation_id=c.organisation_id and h.customer_id=c.id
), audit as (
  select s.organisation_id,s.id,a.*
  from sales s
  cross join lateral (values
    ('loyalty_sale_recorded',s.actor_id),
    ('loyalty_sale_reversed',s.reversed_by)
  ) a(action,actor) where a.actor is not null
)
select
  (select count(*) from balances) as customers,
  (select count(*) from sales) as sales,
  (select count(*) from sales where reversal is not null) as reversals,
  (select count(*) from public.loyalty_ledger) as postings,
  (select count(*) from public.cafe_audit_events) as audit_events,
  (select count(*) from holds) as reservations,
  (select count(*) from sales where rule_id is null) as legacy_sales,
  (select coalesce(sum(delta),0) from public.loyalty_ledger) as net_points,
  (select count(*) from postings p
   full join public.loyalty_ledger l using (organisation_id,sale_id,customer_id,event)
   where (p.expected,p.actor) is distinct from (l.delta,l.actor_id)) as bad_postings,
  (select count(*) from balances b
   where b.customer_id is null or b.available < 0 or b.pending < 0
      or cafe_private.balance(b.organisation_id,b.id) is distinct from
         jsonb_build_object('available',b.available,'pending',b.pending,'reserved',b.reserved)) as bad_balances,
  (select count(*) from sales s
   left join public.loyalty_rule_versions v on v.organisation_id=s.organisation_id and v.id=s.rule_id
   where (s.rule_id is null and s.pos_paid_paise is null) or
     (s.rule_id is not null and (
       s.points_per_hundred is distinct from v.rate or
       s.earned_points <> (s.eligible_paise*v.rate)/10000
     ))) as bad_rates,
  (select count(*) from sales s
   left join sales prior on prior.organisation_id=s.organisation_id and prior.id=s.previous_id
   where s.previous_id is not null and (
     prior.reversal is null or prior.customer_id=s.customer_id or
     (prior.receipt_id,prior.rule_id,prior.reward_version,prior.eligible_paise) is distinct from
     (s.receipt_id,s.rule_id,s.reward_version,s.eligible_paise)
   )) as bad_corrections,
  (select count(*) from sales s
   join public.loyalty_ledger l on l.organisation_id=s.organisation_id and l.sale_id=s.id
   where s.rule_id is not null and l.available_on is distinct from
     case when l.event in ('earned','earn_reversed') then (s.first_sale at time zone 'Asia/Kolkata')::date+1
          when l.event='redeemed' then (s.recorded_at at time zone 'Asia/Kolkata')::date
          else (s.reversed_at at time zone 'Asia/Kolkata')::date end) as bad_unlock_dates,
  (select count(*) from sales s
   left join cafe_private.reward_requests r on r.organisation_id=s.organisation_id and r.id=s.claim_id
   left join public.loyalty_reward_versions v on v.organisation_id=s.organisation_id and v.id=s.reward_version
   where s.rule_id is not null and (
     (s.redeemed_points > 0) <> (s.claim_id is not null) or
     (s.claim_id is not null) <> (s.reward_version is not null) or
     (s.claim_id is not null and (
       r.status is distinct from 'completed' or r.approver is null or r.approved_at is null or
       (r.customer_id,r.outlet_id,r.reward_version,r.amount,v.cost,r.rule_id,r.original_id) is distinct from
       (s.customer_id,s.outlet_id,s.reward_version,s.eligible_paise,s.redeemed_points,s.rule_id,s.previous_id) or
       s.eligible_paise < v.minimum
     ))
   )) as bad_rewards,
  (select count(*) from cafe_private.reward_requests r
   where r.status in ('approved','completed') and (
     r.approved_at is null or r.approver is null or
     (select count(*) from public.cafe_audit_events e
      where e.organisation_id=r.organisation_id and e.subject_id=r.id and e.action='reward_approved'
        and e.actor_id=r.approver) <> 1
   )) as bad_approvals,
  (select count(*) from cafe_private.reward_requests r
   where r.status='completed' and (select count(*) from sales s
     where s.organisation_id=r.organisation_id and s.claim_id=r.id) <> 1) as bad_completed_requests,
  (select count(*) from audit a
   where (select count(*) from public.cafe_audit_events e
     where e.organisation_id=a.organisation_id and e.subject_id=a.id
       and e.actor_id=a.actor and e.action=a.action) <> 1) as bad_audit
`;

try {
  await db.connect();
  await db.query("begin isolation level repeatable read read only");
  const {
    rows: [result],
  } = await db.query(assertions);
  await db.query("rollback");
  console.table(result);
  if (
    Object.entries(result).some(
      ([name, count]) => name.startsWith("bad_") && Number(count) !== 0,
    )
  ) {
    console.error(
      "Loyalty records disagree. Pause affected operations and investigate.",
    );
    process.exitCode = 1;
  } else if (Number(result.sales) === 0) {
    console.warn(
      "No sales to reconcile. Exercise a fictional checkout before signing off.",
    );
  } else {
    console.log(
      "Ledger, reward reservations, account balances and sale audits agree.",
    );
  }
} catch (error) {
  console.error(
    "Could not reconcile the local database. Check the stack and migrations.",
    error.code,
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
