begin;

-- Public links use 256-bit random bearer tokens. Only the token holder can
-- resolve a link; the RPC returns architecture content, never owner identity.
create or replace function public.resolve_public_project_share(share_token text)
returns table (
  id uuid,
  application_name text,
  application_description text,
  nodes jsonb,
  edges jsonb,
  notes text,
  workload jsonb,
  viewport jsonb,
  status text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
security definer
set search_path = ''
as $$
  select p.id, p.application_name, p.application_description,
         p.nodes, p.edges, p.notes, p.workload, p.viewport, p.status,
         p.created_at, p.updated_at
  from public.project_shares s
  join public.projects p on p.id = s.project_id
  where s.token = resolve_public_project_share.share_token
    and s.revoked = false
  limit 1;
$$;

revoke all on function public.resolve_public_project_share(text) from public;
grant execute on function public.resolve_public_project_share(text) to anon, authenticated;

commit;
