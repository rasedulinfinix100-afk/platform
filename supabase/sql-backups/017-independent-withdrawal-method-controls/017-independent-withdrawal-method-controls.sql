-- Migration 017: make withdrawal method controls independent from deposit settings.
-- Existing withdrawal behavior is preserved by copying current shared fee, maximum,
-- and enabled values into withdrawal-specific columns before switching the RPC.

begin;

alter table public.financial_payment_methods
  add column withdrawal_max_amount_atomic bigint,
  add column withdrawal_fee_atomic bigint,
  add column withdrawal_enabled boolean;

update public.financial_payment_methods
   set withdrawal_max_amount_atomic = max_amount_atomic,
       withdrawal_fee_atomic = fee_atomic,
       withdrawal_enabled = enabled;

alter table public.financial_payment_methods
  alter column withdrawal_max_amount_atomic set not null,
  alter column withdrawal_fee_atomic set not null,
  alter column withdrawal_enabled set not null;

alter table public.financial_payment_methods
  add constraint financial_payment_methods_withdrawal_range_check
  check (
    withdrawal_min_amount_atomic > 0
    and withdrawal_max_amount_atomic >= withdrawal_min_amount_atomic
  ),
  add constraint financial_payment_methods_withdrawal_fee_check
  check (
    withdrawal_fee_atomic >= 0
    and withdrawal_fee_atomic < withdrawal_min_amount_atomic
  );

create or replace function public.financial_create_withdrawal(
  p_user_id uuid,
  p_currency text,
  p_amount_atomic bigint,
  p_payment_method text,
  p_payment_channel text,
  p_network text,
  p_destination_account text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_method public.financial_payment_methods%rowtype;
  v_wallet public.wallet_accounts%rowtype;
  v_row public.withdrawal_requests%rowtype;
  v_fee bigint;
begin
  if p_user_id is null or p_amount_atomic is null or p_amount_atomic <= 0 then
    raise exception 'invalid_request';
  end if;

  select * into v_method
    from public.financial_payment_methods
   where id = p_payment_method
     and currency = p_currency
     and withdrawal_enabled = true
   for share;

  if not found then raise exception 'withdrawal_method_unavailable'; end if;

  if p_amount_atomic < v_method.withdrawal_min_amount_atomic
     or p_amount_atomic > v_method.withdrawal_max_amount_atomic then
    raise exception 'withdrawal_amount_out_of_range';
  end if;

  if p_currency = 'BDT'
     and (p_payment_channel is distinct from v_method.channel or p_network is not null) then
    raise exception 'invalid_local_withdrawal_details';
  end if;

  if p_currency = 'USDT'
     and (p_network is distinct from 'BEP20'
       or p_network is distinct from v_method.network
       or p_payment_channel is not null) then
    raise exception 'invalid_crypto_withdrawal_details';
  end if;

  if length(btrim(coalesce(p_destination_account, ''))) not between 6 and 200 then
    raise exception 'invalid_destination';
  end if;

  insert into public.wallet_accounts(user_id, currency)
  values (p_user_id, p_currency)
  on conflict do nothing;

  select * into v_wallet
    from public.wallet_accounts
   where user_id = p_user_id and currency = p_currency
   for update;

  v_fee := v_method.withdrawal_fee_atomic;

  if v_wallet.available_atomic < p_amount_atomic + v_fee then
    raise exception 'insufficient_available_balance';
  end if;

  update public.wallet_accounts
     set available_atomic = available_atomic - p_amount_atomic - v_fee,
         reserved_atomic = reserved_atomic + p_amount_atomic,
         updated_at = now()
   where user_id = p_user_id and currency = p_currency
   returning * into v_wallet;

  insert into public.withdrawal_requests(
    reference_no,user_id,currency,amount_atomic,fee_atomic,
    payment_method,payment_channel,network,destination_account
  )
  values (
    public.financial_create_reference('WDR'),p_user_id,p_currency,p_amount_atomic,v_fee,
    p_payment_method,p_payment_channel,p_network,btrim(p_destination_account)
  )
  returning * into v_row;

  insert into public.wallet_ledger(
    user_id,currency,entry_type,amount_atomic,available_after,reserved_after,
    reference_type,reference_id,idempotency_key,actor_user_id
  )
  values (
    p_user_id,p_currency,'withdrawal_reserve',-(p_amount_atomic+v_fee),
    v_wallet.available_atomic,v_wallet.reserved_atomic,'withdrawal',v_row.id,
    'withdrawal-reserve:'||v_row.id,p_user_id
  );

  return jsonb_build_object(
    'id',v_row.id,'reference_no',v_row.reference_no,'status',v_row.status,
    'available_atomic',v_wallet.available_atomic,'reserved_atomic',v_wallet.reserved_atomic
  );
end;
$function$;

revoke all on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.financial_create_withdrawal(uuid,text,bigint,text,text,text,text)
  to service_role;

commit;
