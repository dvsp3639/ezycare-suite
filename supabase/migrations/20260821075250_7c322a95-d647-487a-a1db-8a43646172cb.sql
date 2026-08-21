alter table public.daycare_bills
  add column if not exists is_supplementary boolean not null default false,
  add column if not exists bill_seq integer not null default 1;

alter table public.daycare_case_items
  add column if not exists bill_id uuid references public.daycare_bills(id) on delete set null;

create index if not exists idx_daycare_case_items_bill on public.daycare_case_items(bill_id);
create index if not exists idx_daycare_bills_session on public.daycare_bills(session_id);

-- Stamp existing items of already-paid bills so history stays locked
update public.daycare_case_items ci
   set bill_id = b.id
  from public.daycare_bills b
 where ci.bill_id is null
   and ci.session_id = b.session_id
   and b.payment_status = 'Paid'
   and ci.item_type <> 'investigation';

create or replace function public.daycare_bill_assign_seq()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.bill_seq is null or new.bill_seq <= 1 then
    select coalesce(max(bill_seq), 0) + 1 into new.bill_seq
      from public.daycare_bills where session_id = new.session_id;
  end if;
  new.is_supplementary := new.bill_seq > 1;
  return new;
end $$;

drop trigger if exists assign_seq_daycare_bills on public.daycare_bills;
create trigger assign_seq_daycare_bills before insert on public.daycare_bills
for each row execute function public.daycare_bill_assign_seq();

-- Recalc only the OPEN (unpaid) bill, using only items not locked to a paid bill
create or replace function public.recalc_daycare_bill(_session_id uuid)
returns void language plpgsql security definer set search_path = public as $$
DECLARE
  _bill public.daycare_bills%ROWTYPE;
  _subtotal numeric := 0;
BEGIN
  SELECT * INTO _bill FROM public.daycare_bills
   WHERE session_id = _session_id AND COALESCE(payment_status, 'Pending') <> 'Paid'
   ORDER BY bill_seq DESC LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;

  SELECT COALESCE(SUM(total), 0) INTO _subtotal
    FROM public.daycare_case_items
   WHERE session_id = _session_id AND item_type <> 'investigation'
     AND (bill_id IS NULL OR bill_id = _bill.id);

  DELETE FROM public.daycare_bill_items WHERE bill_id = _bill.id;

  INSERT INTO public.daycare_bill_items (hospital_id, bill_id, description, category, qty, unit_price, total)
  SELECT ci.hospital_id, _bill.id, ci.name,
         CASE ci.item_type
           WHEN 'procedure' THEN 'Treatment'
           WHEN 'medicine' THEN 'Medicine'
           ELSE 'Consumable' END,
         ci.qty, ci.unit_price, ci.total
  FROM public.daycare_case_items ci
  WHERE ci.session_id = _session_id AND ci.qty > 0 AND ci.item_type <> 'investigation'
    AND (ci.bill_id IS NULL OR ci.bill_id = _bill.id);

  UPDATE public.daycare_bills
     SET subtotal = _subtotal,
         grand_total = GREATEST(0, _subtotal - COALESCE(discount, 0) + COALESCE(tax, 0))
   WHERE id = _bill.id;
END $$;

-- Keep the open bill in sync whenever case items change
create or replace function public.daycare_case_items_recalc()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.recalc_daycare_bill(coalesce(new.session_id, old.session_id));
  return null;
end $$;

drop trigger if exists recalc_bill_daycare_case_items on public.daycare_case_items;
create trigger recalc_bill_daycare_case_items
after insert or update or delete on public.daycare_case_items
for each row execute function public.daycare_case_items_recalc();

-- Lock a bill on payment: stamp its items so they can never be edited again
create or replace function public.daycare_mark_bill_paid(_bill_id uuid, _payment_mode text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare _bill public.daycare_bills%rowtype;
begin
  select * into _bill from public.daycare_bills where id = _bill_id for update;
  if not found then raise exception 'Bill not found'; end if;
  if _bill.payment_status = 'Paid' then
    return jsonb_build_object('success', true, 'already_paid', true);
  end if;

  update public.daycare_case_items
     set bill_id = _bill_id
   where session_id = _bill.session_id
     and bill_id is null
     and item_type <> 'investigation';

  update public.daycare_bills
     set payment_status = 'Paid',
         payment_mode = _payment_mode,
         amount_paid = grand_total,
         collected_at = now(),
         collected_by = auth.uid(),
         collected_by_name = coalesce((select full_name from public.profiles where user_id = auth.uid()), collected_by_name)
   where id = _bill_id;

  return jsonb_build_object('success', true, 'bill_id', _bill_id);
end $$;

revoke all on function public.daycare_mark_bill_paid(uuid, text) from public, anon;
grant execute on function public.daycare_mark_bill_paid(uuid, text) to authenticated, service_role;
revoke all on function public.recalc_daycare_bill(uuid) from public, anon;
grant execute on function public.recalc_daycare_bill(uuid) to authenticated, service_role;