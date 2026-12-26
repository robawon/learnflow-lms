create or replace function public.method_rating_summary()
returns table (method_id int, avg_rating numeric, rating_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select mf.method_id,
         round(avg(mf.rating)::numeric, 1) as avg_rating,
         count(*) as rating_count
  from public.method_feedback mf
  where public.is_active_user()
  group by mf.method_id;
$$;

revoke all on function public.method_rating_summary() from public;
grant execute on function public.method_rating_summary() to authenticated;