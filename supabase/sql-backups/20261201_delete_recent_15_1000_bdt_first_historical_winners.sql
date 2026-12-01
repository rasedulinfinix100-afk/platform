-- Permanent removal of the 15 most recent Historical Winners
-- Scope: BDT 1,000 ticket (ticket_price_bdt_atomic = 100000), first rank
-- Source batch: 0d97e7a3-0124-4e7e-8b14-909d02435b85
-- IMPORTANT: This script deletes the linked archive tickets, historical winner
-- records, and their imported source rows. It does NOT delete user profiles,
-- other winners, or the import batch itself.
-- Review and execute only after explicit approval.

begin;

create temporary table _delete_recent_15_winners (
  winner_id uuid primary key,
  import_row_id uuid not null unique
) on commit drop;

insert into _delete_recent_15_winners (winner_id, import_row_id) values
('38b765c1-030c-4cc0-ba33-62316eb9941f', 'a88c409f-5b31-418f-8bf3-d70938f43a4a'),
('e55a90de-f4b2-4448-9aa8-efbccf6bbd4e', '0e0d4a43-853f-44a3-8535-3fcf841aca42'),
('bfd1da97-d059-4717-bfee-cb0736a33eed', 'a355df14-97aa-4f02-934e-6d9f4439a191'),
('ec5932e7-1520-4e9f-a0e4-0e7c36641068', 'e6b56fa5-7f7a-4883-bebf-61191215e02d'),
('64815cc9-5e58-4962-bf83-574e7ab21bb6', '2fb00fc4-8ae5-4f5d-968b-def5a64f06fb'),
('08aa031e-caa7-43d7-b27c-49729dbcae44', 'e84c2d0f-94e3-4f9a-b6f2-1f4485bc4ec6'),
('2625f868-3a98-4505-98a3-bbada8591df1', '9bfc180b-d585-4c6b-84f4-33f7f8f8f784'),
('dbcc8e73-ce15-46d0-87e9-9648abffe5cb', '21b53428-9ab1-4fe4-aebc-fbb487245f3e'),
('23a64c33-8a5f-421d-8d78-21dc086ecb51', '8bf58826-25d0-4257-949c-544c23f7910c'),
('8963b199-d4fa-4405-8412-055030a666e2', '99eebf3b-efc0-4785-bab9-163306b0c894'),
('6af718d1-b5b8-4c94-8084-00c6f06f771c', 'b485134f-a389-4b2e-92d6-29193c7e7fe2'),
('aa71dcc3-5dcd-4efd-ad5c-03517a43c3f9', 'ecb2a62e-4686-4a7f-adf8-931c9c87734b'),
('aabdfd95-bcbd-4f6c-9462-cede1263eb03', '71f576ed-d93e-4585-a2d3-a9a82f5c5673'),
('2cc0a437-56c4-4339-936c-d34636b390eb', '62e621bb-82b9-47a4-a660-a7f3aab05271'),
('e17d332f-2288-4c85-9eae-c9aba1d7266d', 'cf85d06c-4e9c-459d-b65e-127775a1143a');

do $$
declare
  v_winners integer;
  v_rows integer;
  v_tickets integer;
  v_batch_rows integer;
  v_batch_imported integer;
begin
  select count(*) into v_winners
  from public.historical_winners hw
  join _delete_recent_15_winners d
    on d.winner_id = hw.id
   and d.import_row_id = hw.import_row_id
  where hw.batch_id = '0d97e7a3-0124-4e7e-8b14-909d02435b85'
    and hw.ticket_price_bdt_atomic = 100000
    and hw.winner_rank = 'first';

  select count(*) into v_rows
  from public.historical_winner_import_rows ir
  join _delete_recent_15_winners d
    on d.import_row_id = ir.id
   and d.winner_id = ir.historical_winner_id
  where ir.batch_id = '0d97e7a3-0124-4e7e-8b14-909d02435b85'
    and ir.status = 'imported';

  select count(*) into v_tickets
  from public.historical_winner_tickets ht
  join _delete_recent_15_winners d on d.winner_id = ht.historical_winner_id;

  if v_winners <> 15 or v_rows <> 15 or v_tickets <> 15 then
    raise exception 'Safety stop: expected 15 winners, 15 import rows and 15 archive tickets; found %, %, %',
      v_winners, v_rows, v_tickets;
  end if;

  select row_count, imported_count
    into v_batch_rows, v_batch_imported
  from public.historical_winner_import_batches
  where id = '0d97e7a3-0124-4e7e-8b14-909d02435b85'
  for update;

  if v_batch_rows <> 100 or v_batch_imported <> 100 then
    raise exception 'Safety stop: source batch counters changed (row_count %, imported_count %)',
      v_batch_rows, v_batch_imported;
  end if;
end $$;

delete from public.historical_winner_tickets ht
using _delete_recent_15_winners d
where ht.historical_winner_id = d.winner_id;

delete from public.historical_winners hw
using _delete_recent_15_winners d
where hw.id = d.winner_id
  and hw.import_row_id = d.import_row_id
  and hw.batch_id = '0d97e7a3-0124-4e7e-8b14-909d02435b85';

delete from public.historical_winner_import_rows ir
using _delete_recent_15_winners d
where ir.id = d.import_row_id
  and ir.historical_winner_id = d.winner_id
  and ir.batch_id = '0d97e7a3-0124-4e7e-8b14-909d02435b85';

update public.historical_winner_import_batches
set row_count = row_count - 15,
    imported_count = imported_count - 15
where id = '0d97e7a3-0124-4e7e-8b14-909d02435b85'
  and row_count = 100
  and imported_count = 100;

-- Post-delete assertions: all 15 targets must be absent; batch must be 85/85.
do $$
begin
  if exists (
    select 1
    from public.historical_winners hw
    join _delete_recent_15_winners d on d.winner_id = hw.id
  ) then
    raise exception 'Post-delete check failed: target historical winners remain';
  end if;

  if exists (
    select 1
    from public.historical_winner_import_rows ir
    join _delete_recent_15_winners d on d.import_row_id = ir.id
  ) then
    raise exception 'Post-delete check failed: target import rows remain';
  end if;

  if exists (
    select 1
    from public.historical_winner_tickets ht
    join _delete_recent_15_winners d on d.winner_id = ht.historical_winner_id
  ) then
    raise exception 'Post-delete check failed: target archive tickets remain';
  end if;

  if not exists (
    select 1
    from public.historical_winner_import_batches
    where id = '0d97e7a3-0124-4e7e-8b14-909d02435b85'
      and row_count = 85
      and imported_count = 85
  ) then
    raise exception 'Post-delete check failed: source batch counters are not 85/85';
  end if;
end $$;

commit;
