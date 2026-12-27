-- Structure only, safe to run again at any time: existing rows, tasks and
-- edited links are left alone.
insert into public.workspaces (name)
select 'Projects' where not exists (select 1 from public.workspaces);

insert into public.modules (slug, name, position) values
  ('konu', 'KONU', 1), ('draperu', 'DraperU', 2), ('landplan', 'Landplan', 3)
on conflict do nothing;

insert into public.boards (workspace_id, module_slug, slug, name, position)
select w.id, v.module_slug, v.slug, v.name, v.position
from public.workspaces w
cross join (values
  ('konu', 'pulse', 'Konu Pulse', 1),
  ('konu', 'gis', 'Konu GIS', 2),
  ('konu', 'v2', 'KONU V2', 3),
  ('konu', 'ai', 'Konu AI', 4),
  ('konu', 'voice', 'Konu Voice', 5),
  ('konu', 'hub', 'Konu HUB', 6),
  ('draperu', 'draperu', 'DraperU', 1),
  ('landplan', 'landplan', 'Landplan', 1)
) as v (module_slug, slug, name, position)
on conflict (workspace_id, module_slug, slug) do nothing;
