revoke all on function public.daycare_bill_assign_seq() from public, anon, authenticated;
revoke all on function public.daycare_case_items_recalc() from public, anon, authenticated;
grant execute on function public.daycare_bill_assign_seq() to service_role;
grant execute on function public.daycare_case_items_recalc() to service_role;