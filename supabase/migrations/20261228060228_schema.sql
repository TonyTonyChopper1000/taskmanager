-- Projects task manager: structure, history and protection rules.
--
-- Access model: the app has no sign-in. Browser roles (anon, authenticated) get
-- no table or function access at all. Every read and write goes through the
-- Next.js server, which holds the secret key.

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  time_zone text not null default 'Asia/Kolkata',
  -- Earliest moment from which status history is known to be complete.
  history_started_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
comment on column public.workspaces.history_started_at is
  'Reports warn about any period that starts before this moment. Move it back only after importing verified history.';

-- Names used for assignees and comment authors. These are labels, not accounts.
create table public.people (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id),
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (workspace_id, id)
);
create unique index people_name_once on public.people (workspace_id, lower(btrim(name)));

create table public.modules (
  slug text primary key check (slug in ('konu', 'draperu', 'landplan')),
  name text not null,
  position smallint not null unique
);

create table public.boards (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id),
  module_slug text not null references public.modules (slug),
  slug text not null,
  name text not null,
  position smallint not null,
  source_url text check (source_url is null or (source_url ~* '^https://[^[:space:]/]+' and length(source_url) <= 2000)),
  repository_url text check (repository_url is null or (repository_url ~* '^https://[^[:space:]/]+' and length(repository_url) <= 2000)),
  unique (workspace_id, module_slug, slug),
  unique (workspace_id, id),
  -- The only eight destinations that can exist. There is no parent KONU board.
  constraint boards_fixed_destinations check (
    (module_slug, slug, name) in (
      ('konu', 'pulse', 'Konu Pulse'),
      ('konu', 'gis', 'Konu GIS'),
      ('konu', 'v2', 'KONU V2'),
      ('konu', 'ai', 'Konu AI'),
      ('konu', 'voice', 'Konu Voice'),
      ('konu', 'hub', 'Konu HUB'),
      ('draperu', 'draperu', 'DraperU'),
      ('landplan', 'landplan', 'Landplan')
    )
  )
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  board_id uuid not null,
  title text not null check (length(btrim(title)) between 1 and 300),
  description text not null default '' check (length(description) <= 10000),
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  priority text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  work_type text not null default 'other' check (work_type in ('feature', 'improvement', 'bug_fix', 'other')),
  outcome text check (outcome is null or length(outcome) <= 1000),
  assignee_id uuid,
  due_date date,
  position integer not null default 0,
  creator_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  foreign key (workspace_id, board_id) references public.boards (workspace_id, id),
  foreign key (workspace_id, assignee_id) references public.people (workspace_id, id),
  foreign key (workspace_id, creator_id) references public.people (workspace_id, id)
);
create index tasks_active_order on public.tasks (board_id, status, position, id) where archived_at is null;
create index tasks_board on public.tasks (workspace_id, board_id);
create index tasks_assignee on public.tasks (workspace_id, assignee_id);
create index tasks_creator on public.tasks (workspace_id, creator_id);

create table public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id),
  body text not null check (length(btrim(body)) between 1 and 500),
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index checklist_items_task on public.checklist_items (task_id, position, id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  task_id uuid not null references public.tasks (id),
  author_id uuid not null,
  body text not null check (length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, author_id) references public.people (workspace_id, id)
);
create index comments_task on public.comments (task_id, created_at, id);
create index comments_author on public.comments (workspace_id, author_id);

-- Append-only history. `seq` breaks ties, so ordering is always deterministic.
create table public.task_status_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  task_id uuid not null references public.tasks (id),
  board_id uuid not null references public.boards (id),
  kind text not null default 'status' check (kind in ('status', 'archived', 'restored')),
  previous_status text check (previous_status in ('not_started', 'in_progress', 'completed')),
  new_status text not null check (new_status in ('not_started', 'in_progress', 'completed')),
  title text not null,
  work_type text not null,
  priority text not null,
  outcome text,
  occurred_at timestamptz not null default clock_timestamp()
);
create index task_status_events_board on public.task_status_events (board_id, task_id, occurred_at desc, seq desc);
create index task_status_events_task on public.task_status_events (task_id, occurred_at desc, seq desc);
create index task_status_events_time on public.task_status_events (occurred_at);

-- ---------------------------------------------------------------- protections

create function public.reject_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% on % is not allowed', tg_op, tg_table_name using errcode = '42501';
end $$;

create trigger events_are_immutable before update or delete on public.task_status_events
  for each row execute function public.reject_change();
create trigger events_no_truncate before truncate on public.task_status_events
  for each statement execute function public.reject_change();
create trigger boards_no_delete before delete on public.boards
  for each row execute function public.reject_change();
create trigger modules_are_fixed before update or delete on public.modules
  for each row execute function public.reject_change();

create function public.protect_board() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (new.id, new.workspace_id, new.module_slug, new.slug, new.name, new.position)
     is distinct from (old.id, old.workspace_id, old.module_slug, old.slug, old.name, old.position) then
    raise exception 'Boards are fixed. Only their links can change.' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger boards_only_links_change before update on public.boards
  for each row execute function public.protect_board();

create function public.tasks_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.title := btrim(new.title);
  new.outcome := nullif(btrim(new.outcome), '');
  if tg_op = 'UPDATE' then
    if (new.id, new.board_id, new.workspace_id, new.created_at)
       is distinct from (old.id, old.board_id, old.workspace_id, old.created_at) then
      raise exception 'A task cannot change board.' using errcode = '42501';
    end if;
    -- Renumbering a column is not an edit of each task in it.
    if (to_jsonb(new) - 'position' - 'updated_at') is distinct from (to_jsonb(old) - 'position' - 'updated_at') then
      new.updated_at := now();
    end if;
  end if;
  return new;
end $$;
create trigger tasks_before_write before insert or update on public.tasks
  for each row execute function public.tasks_before_write();

-- History is written by the same transaction as the change it records.
--
-- `app.import_event_time` exists for importing verified history over a direct
-- database connection (it cannot be set through the API):
--   a timestamp -> record the event at that verified time
--   'unknown'   -> record no event, so reports flag the task as undated
create function public.record_task_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_import text := nullif(current_setting('app.import_event_time', true), '');
  v_at timestamptz;
begin
  if v_import = 'unknown' then return null; end if;
  v_at := coalesce(v_import::timestamptz, clock_timestamp());

  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.task_status_events
      (task_id, board_id, kind, previous_status, new_status, title, work_type, priority, outcome, occurred_at)
    values
      (new.id, new.board_id, 'status', case when tg_op = 'UPDATE' then old.status end, new.status,
       new.title, new.work_type, new.priority, new.outcome, v_at);
  end if;
  if tg_op = 'UPDATE' and (new.archived_at is null) is distinct from (old.archived_at is null) then
    insert into public.task_status_events
      (task_id, board_id, kind, previous_status, new_status, title, work_type, priority, outcome, occurred_at)
    values
      (new.id, new.board_id, case when new.archived_at is null then 'restored' else 'archived' end,
       new.status, new.status, new.title, new.work_type, new.priority, new.outcome, v_at);
  end if;
  return null;
end $$;
create trigger tasks_record_event after insert or update on public.tasks
  for each row execute function public.record_task_event();

-- ------------------------------------------------------------ change signals

-- Sends "something changed on this board" to open browsers. It carries a board
-- id and nothing else; browsers then re-read through the server.
create function public.signal_board(p_board uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('board_id', p_board), 'changed', 'boards', false);
exception when others then
  -- A missed signal must never block saving. Browsers also re-read on focus and on a timer.
  raise warning 'board signal failed: %', sqlerrm;
end $$;

create function public.signal_from_tasks() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct board_id from changed loop perform public.signal_board(v); end loop;
  return null;
end $$;
create trigger tasks_signal_insert after insert on public.tasks
  referencing new table as changed for each statement execute function public.signal_from_tasks();
create trigger tasks_signal_update after update on public.tasks
  referencing new table as changed for each statement execute function public.signal_from_tasks();

create function public.signal_from_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct t.board_id from changed c join public.tasks t on t.id = c.task_id
  loop perform public.signal_board(v); end loop;
  return null;
end $$;
create trigger checklist_signal_insert after insert on public.checklist_items
  referencing new table as changed for each statement execute function public.signal_from_child();
create trigger checklist_signal_update after update on public.checklist_items
  referencing new table as changed for each statement execute function public.signal_from_child();
create trigger checklist_signal_delete after delete on public.checklist_items
  referencing old table as changed for each statement execute function public.signal_from_child();
create trigger comments_signal_insert after insert on public.comments
  referencing new table as changed for each statement execute function public.signal_from_child();

create function public.signal_from_boards() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform public.signal_board(new.id);
  return null;
end $$;
create trigger boards_signal_update after update on public.boards
  for each row execute function public.signal_from_boards();
