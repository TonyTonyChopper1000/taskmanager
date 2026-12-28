-- Server-only operations. Each one is a single transaction.

-- Places a task before `p_before` (or last) and saves status and position
-- together. Locking the board row makes simultaneous moves run one at a time.
create function public.move_task(p_task uuid, p_status text, p_before uuid default null)
returns void language plpgsql set search_path = '' as $$
declare
  v_board uuid;
  v_ids uuid[];
  v_at integer;
begin
  select board_id into v_board from public.tasks where id = p_task and archived_at is null;
  if v_board is null then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  perform 1 from public.boards where id = v_board for update;

  select coalesce(array_agg(id order by position, id), '{}') into v_ids
  from public.tasks
  where board_id = v_board and status = p_status and archived_at is null and id <> p_task;

  v_at := array_position(v_ids, p_before);
  if v_at is null then
    v_ids := v_ids || p_task;
  else
    v_ids := v_ids[1:v_at - 1] || p_task || v_ids[v_at:];
  end if;

  update public.tasks t
     set status = p_status, position = o.n::integer
    from unnest(v_ids) with ordinality as o (id, n)
   where t.id = o.id and (t.status, t.position) is distinct from (p_status, o.n::integer);
end $$;

-- `p_id` comes from the browser, so retrying a create that already succeeded
-- returns the same task instead of adding a second one.
create function public.create_task(
  p_id uuid, p_board uuid, p_title text, p_status text default 'not_started', p_creator uuid default null
) returns void language plpgsql set search_path = '' as $$
declare v_workspace uuid;
begin
  select workspace_id into v_workspace from public.boards where id = p_board for update;
  if v_workspace is null then
    raise exception 'Board not found' using errcode = 'P0002';
  end if;
  insert into public.tasks (id, workspace_id, board_id, title, status, creator_id, position)
  values (p_id, v_workspace, p_board, p_title, p_status, p_creator,
    -- New tasks go to the top of their column, where they can be seen.
    (select coalesce(min(position), 1) - 1 from public.tasks
      where board_id = p_board and status = p_status and archived_at is null))
  on conflict (id) do nothing;
end $$;

-- Archives or restores. A restored task returns to the end of its column.
create function public.set_task_archived(p_task uuid, p_archived boolean)
returns void language plpgsql set search_path = '' as $$
declare v public.tasks;
begin
  select * into v from public.tasks where id = p_task;
  if v.id is null then raise exception 'Task not found' using errcode = 'P0002'; end if;
  perform 1 from public.boards where id = v.board_id for update;
  if p_archived then
    update public.tasks set archived_at = now() where id = p_task and archived_at is null;
  else
    update public.tasks set archived_at = null, position =
      (select coalesce(max(position), 0) + 1 from public.tasks
        where board_id = v.board_id and status = v.status and archived_at is null)
    where id = p_task and archived_at is not null;
  end if;
end $$;

create function public.board_counts()
returns table (board_id uuid, open_count bigint, completed_count bigint, total_count bigint)
language sql stable set search_path = '' as $$
  select b.id,
         count(t.id) filter (where t.status <> 'completed'),
         count(t.id) filter (where t.status = 'completed'),
         count(t.id)
  from public.boards b
  left join public.tasks t on t.board_id = b.id and t.archived_at is null
  group by b.id
$$;

create function public.board_tasks(p_board uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'board_id', t.board_id, 'title', t.title, 'description', t.description,
    'status', t.status, 'priority', t.priority, 'work_type', t.work_type, 'outcome', t.outcome,
    'assignee_id', t.assignee_id, 'due_date', t.due_date, 'archived_at', t.archived_at,
    'created_at', t.created_at, 'updated_at', t.updated_at,
    'checklist_done', c.done, 'checklist_total', c.total
  ) order by t.position, t.id), '[]'::jsonb)
  from public.tasks t
  cross join lateral (
    select count(*) filter (where i.done) as done, count(*) as total
    from public.checklist_items i where i.task_id = t.id
  ) c
  where t.board_id = p_board and t.archived_at is null
$$;

create function public.search_tasks(p_query text)
returns table (id uuid, title text, status text, board_id uuid)
language sql stable set search_path = '' as $$
  select t.id, t.title, t.status, t.board_id
  from public.tasks t
  where t.archived_at is null and length(btrim(p_query)) > 0
    and (strpos(lower(t.title), lower(btrim(p_query))) > 0
      or strpos(lower(t.description), lower(btrim(p_query))) > 0)
  order by strpos(lower(t.title), lower(btrim(p_query))) = 0, t.status = 'completed', t.updated_at desc, t.id
  limit 20
$$;

-- Everything a report needs, read in one statement so all totals share one
-- snapshot. Dates are inclusive local calendar dates.
create function public.report_data(p_boards uuid[], p_from date, p_to date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ws public.workspaces;
  v_now timestamptz := now();
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  select w.* into v_ws from public.workspaces w order by w.created_at limit 1;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The start date must be on or before the end date.' using errcode = '22023';
  end if;
  if p_to > (v_now at time zone v_ws.time_zone)::date then
    raise exception 'The end date cannot be in the future.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_boards), 0) = 0 or exists (
    select 1 from unnest(p_boards) x
    where not exists (select 1 from public.boards b where b.id = x and b.workspace_id = v_ws.id)
  ) then
    raise exception 'Unknown board.' using errcode = '22023';
  end if;
  v_start := p_from::timestamp at time zone v_ws.time_zone;
  v_end := least((p_to + 1)::timestamp at time zone v_ws.time_zone, v_now);

  with last_status as (
    select distinct on (e.task_id) e.*
    from public.task_status_events e
    where e.board_id = any (p_boards) and e.kind = 'status' and e.occurred_at < v_end
    order by e.task_id, e.occurred_at desc, e.seq desc
  ), last_archive as (
    select distinct on (e.task_id) e.task_id, e.kind
    from public.task_status_events e
    where e.board_id = any (p_boards) and e.kind <> 'status' and e.occurred_at < v_end
    order by e.task_id, e.occurred_at desc, e.seq desc
  ), active as (
    select l.* from last_status l left join last_archive a using (task_id)
    where a.kind is distinct from 'archived'
  ), completed as (
    select l.*, (l.occurred_at at time zone v_ws.time_zone)::date as local_date
    from last_status l
    where l.new_status = 'completed' and l.occurred_at >= v_start
  ), reopened as (
    select a.*, r.reopened_at
    from active a
    cross join lateral (
      select max(e.occurred_at) as reopened_at from public.task_status_events e
      where e.task_id = a.task_id and e.kind = 'status' and e.previous_status = 'completed'
        and e.occurred_at >= v_start and e.occurred_at < v_end
    ) r
    where a.new_status <> 'completed' and r.reopened_at is not null
  ), started as (
    -- Moved into progress during the period and still in progress at its end.
    select a.* from active a
    where a.new_status = 'in_progress' and a.occurred_at >= v_start
      and a.previous_status is distinct from 'completed'
      and not exists (select 1 from reopened r where r.task_id = a.task_id)
  ), upcoming as (
    -- What is open right now. Always current, whatever period was chosen.
    select t.*, p.name as assignee
    from public.tasks t left join public.people p on p.id = t.assignee_id
    where t.board_id = any (p_boards) and t.archived_at is null and t.status <> 'completed'
  ), undated as (
    select t.id, t.board_id, t.title from public.tasks t
    where t.board_id = any (p_boards) and t.status = 'completed'
      and not exists (select 1 from public.task_status_events e where e.task_id = t.id and e.kind = 'status')
  )
  select jsonb_build_object(
    'time_zone', v_ws.time_zone,
    'today', (v_now at time zone v_ws.time_zone)::date,
    'generated_at', v_now,
    'history_started_at', v_ws.history_started_at,
    'history_start_date', (v_ws.history_started_at at time zone v_ws.time_zone)::date,
    'history_missing', v_ws.history_started_at >= v_end,
    'history_partial', v_ws.history_started_at > v_start,
    'boards', (
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.name, 'module', b.module_slug, 'slug', b.slug,
        'source_url', b.source_url, 'repository_url', b.repository_url
      ) order by m.position, b.position)
      from public.boards b join public.modules m on m.slug = b.module_slug where b.id = any (p_boards)),
    'completed', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', c.task_id, 'board_id', c.board_id, 'title', c.title, 'work_type', c.work_type,
        'priority', c.priority, 'outcome', c.outcome, 'completed_at', c.occurred_at, 'local_date', c.local_date
      ) order by c.occurred_at desc, c.seq desc) from completed c), '[]'::jsonb),
    'reopened', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', r.task_id, 'board_id', r.board_id, 'title', r.title, 'status', r.new_status,
        'local_date', (r.reopened_at at time zone v_ws.time_zone)::date
      ) order by r.reopened_at desc, r.seq desc) from reopened r), '[]'::jsonb),
    'added', (
      select count(*) from public.task_status_events e
      where e.board_id = any (p_boards) and e.kind = 'status' and e.previous_status is null
        and e.occurred_at >= v_start and e.occurred_at < v_end),
    'started', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', s.task_id, 'board_id', s.board_id, 'title', s.title,
        'local_date', (s.occurred_at at time zone v_ws.time_zone)::date
      ) order by s.occurred_at desc, s.seq desc) from started s), '[]'::jsonb),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object(
        'task_id', u.id, 'board_id', u.board_id, 'title', u.title, 'status', u.status, 'priority', u.priority,
        'outcome', u.outcome, 'description', left(u.description, 600), 'assignee', u.assignee, 'due_date', u.due_date
      ) order by u.status = 'in_progress' desc,
        array_position(array['urgent', 'high', 'medium', 'low'], u.priority),
        u.due_date nulls last, u.position, u.id) from upcoming u), '[]'::jsonb),
    'undated', coalesce((
      select jsonb_agg(jsonb_build_object('task_id', u.id, 'board_id', u.board_id, 'title', u.title)
        order by u.title, u.id) from undated u), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- ------------------------------------------------------------- access rules

-- RLS on with no policies means browser roles see nothing, even if a grant
-- were added by mistake later.
alter table public.workspaces enable row level security;
alter table public.people enable row level security;
alter table public.modules enable row level security;
alter table public.boards enable row level security;
alter table public.tasks enable row level security;
alter table public.checklist_items enable row level security;
alter table public.comments enable row level security;
alter table public.task_status_events enable row level security;

-- Named one by one, because the database may be shared with other apps whose
-- tables and functions also live in `public`. Never use "all ... in schema" here.
revoke all on
  public.workspaces, public.people, public.modules, public.boards, public.tasks,
  public.checklist_items, public.comments, public.task_status_events
from anon, authenticated, service_role;
revoke all on sequence public.task_status_events_seq_seq from anon, authenticated, service_role;
revoke all on function
  public.reject_change(), public.protect_board(), public.tasks_before_write(), public.record_task_event(),
  public.signal_board(uuid), public.signal_from_tasks(), public.signal_from_child(), public.signal_from_boards(),
  public.move_task(uuid, text, uuid),
  public.create_task(uuid, uuid, text, text, uuid),
  public.set_task_archived(uuid, boolean),
  public.board_counts(),
  public.board_tasks(uuid),
  public.search_tasks(text),
  public.report_data(uuid[], date, date)
from public, anon, authenticated, service_role;

-- The server's key gets only what the app does. It cannot delete tasks, add
-- boards or modules, or write history.
grant usage on schema public to service_role;
grant select on
  public.workspaces, public.people, public.modules, public.boards, public.tasks,
  public.checklist_items, public.comments, public.task_status_events
to service_role;
grant insert on public.people, public.comments, public.checklist_items, public.tasks to service_role;
grant update (title, description, status, priority, work_type, outcome, assignee_id, due_date, position, archived_at)
  on public.tasks to service_role;
grant update (body, done, position), delete on public.checklist_items to service_role;
grant update (source_url, repository_url) on public.boards to service_role;
grant execute on function
  public.move_task(uuid, text, uuid),
  public.create_task(uuid, uuid, text, text, uuid),
  public.set_task_archived(uuid, boolean),
  public.board_counts(),
  public.board_tasks(uuid),
  public.search_tasks(text),
  public.report_data(uuid[], date, date)
to service_role;
