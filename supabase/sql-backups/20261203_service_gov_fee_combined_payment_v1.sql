-- Combined Service Gov Fee submission and atomic approval.
-- Existing per-fee table remains intact for legacy compatibility and the
-- withdrawal gate. A combined batch is the new user-facing payment unit.
create table if not exists public.service_gov_fee_payment_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  fee_items jsonb not null check (jsonb_typeof(fee_items) = 'array' and jsonb_array_length(fee_items) = 6),
  total_bdt_atomic bigint not null check (total_bdt_atomic >= 0),
  balance_bdt_atomic_snapshot bigint not null check (balance_bdt_atomic_snapshot >= 0),
  payment_method text not null check (payment_method in ('bank','bkash1','bkash2','bkash3')),
  payment_currency text not null default 'BDT' check (payment_currency = 'BDT'),
  payment_amount_atomic bigint not null check (payment_amount_atomic >= 0),
  transaction_reference text not null check (char_length(transaction_reference) between 4 and 120),
  proof_path text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_reason text,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists service_gov_fee_batches_user_status_idx
  on public.service_gov_fee_payment_batches(user_id,status,created_at desc);
create index if not exists service_gov_fee_batches_created_idx
  on public.service_gov_fee_payment_batches(created_at desc);
alter table public.service_gov_fee_payment_batches enable row level security;
revoke all on public.service_gov_fee_payment_batches from anon, authenticated;
grant select,insert,update,delete on public.service_gov_fee_payment_batches to service_role;

create or replace function public.service_gov_fee_review_batch(
  p_batch_id uuid,
  p_decision text,
  p_admin_id uuid,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_batch public.service_gov_fee_payment_batches%rowtype;
  v_item jsonb;
begin
  if p_decision not in ('approved','rejected') then
    raise exception 'invalid_review_decision';
  end if;
  update public.service_gov_fee_payment_batches
     set status=p_decision,
         review_reason=left(coalesce(p_reason,''),1000),
         reviewed_by=p_admin_id,
         reviewed_at=now(),
         updated_at=now()
   where id=p_batch_id and status='pending'
   returning * into v_batch;
  if not found then
    raise exception 'batch_not_pending';
  end if;

  if p_decision='approved' then
    for v_item in select value from jsonb_array_elements(v_batch.fee_items)
    loop
      insert into public.service_gov_fee_payments(
        user_id,fee_key,fee_label,fee_percent,fee_amount_bdt_atomic,
        balance_bdt_atomic_snapshot,usdt_rate_snapshot,payment_method,
        proof_path,status,review_reason,reviewed_by,reviewed_at,
        transaction_reference,payment_currency,payment_amount_atomic,updated_at
      ) values (
        v_batch.user_id,
        v_item->>'fee_key',
        v_item->>'fee_label',
        (v_item->>'fee_percent')::numeric,
        (v_item->>'amount_bdt_atomic')::bigint,
        v_batch.balance_bdt_atomic_snapshot,
        1,
        v_batch.payment_method,
        v_batch.proof_path,
        'approved',
        null,
        p_admin_id,
        now(),
        v_batch.transaction_reference,
        'BDT',
        (v_item->>'amount_bdt_atomic')::bigint,
        now()
      )
      on conflict (user_id,fee_key) do update set
        fee_label=excluded.fee_label,
        fee_percent=excluded.fee_percent,
        fee_amount_bdt_atomic=excluded.fee_amount_bdt_atomic,
        balance_bdt_atomic_snapshot=excluded.balance_bdt_atomic_snapshot,
        usdt_rate_snapshot=excluded.usdt_rate_snapshot,
        payment_method=excluded.payment_method,
        proof_path=excluded.proof_path,
        status='approved',
        review_reason=null,
        reviewed_by=p_admin_id,
        reviewed_at=now(),
        transaction_reference=excluded.transaction_reference,
        payment_currency='BDT',
        payment_amount_atomic=excluded.payment_amount_atomic,
        updated_at=now();
    end loop;
  end if;
  return jsonb_build_object('ok',true,'batch_id',v_batch.id,'status',p_decision);
end;
$$;
revoke all on function public.service_gov_fee_review_batch(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.service_gov_fee_review_batch(uuid,text,uuid,text) to service_role;
