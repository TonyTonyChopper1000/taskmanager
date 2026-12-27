-- OPTIONAL fictional tasks for trying the app locally. Never part of setup.
-- Load with:  npm run db:demo      Remove with:  npm run db:reset
-- Refuses to run on a database that already has tasks.
do $$
declare
  ws uuid := (select id from public.workspaces limit 1);
  tz text := (select time_zone from public.workspaces limit 1);
  r record;
  v_id uuid;
begin
  if exists (select 1 from public.tasks) then
    raise exception 'This database already has tasks, so the demo was not loaded.';
  end if;
  update public.workspaces set history_started_at = now() - interval '40 days';
  insert into public.people (workspace_id, name) values (ws, 'Demo Asha'), (ws, 'Demo Ravi'), (ws, 'Demo Meera');
  update public.boards set repository_url = 'https://github.com/example/konu-gis', source_url = 'https://gis.example.com' where slug = 'gis';
  update public.boards set repository_url = 'https://github.com/example/konu-pulse' where slug = 'pulse';
  update public.boards set repository_url = 'https://github.com/example/konu-voice' where slug = 'voice';

  for r in
    select row_number() over () as n, * from (values
      -- board, title, status, type, priority, days ago finished or started, outcome, description, owner, due in days
      ('gis', 'Saved plot selection', 'completed', 'feature', 'high', 1, 'Users can zoom out and compare nearby plots without losing their selection.', '', 'Demo Asha', null::int),
      ('gis', 'Faster map loading on slow connections', 'completed', 'improvement', 'medium', 2, 'The map now appears before all the detail has loaded, so people can start right away.', '', 'Demo Ravi', null),
      ('gis', 'Keep selected plots visible after zooming out', 'in_progress', 'bug_fix', 'urgent', 1, null, 'Selected plots disappear when the map is zoomed out past the district level. They should stay highlighted.', 'Demo Asha', -1),
      ('gis', 'Export selected plots as a shareable map', 'not_started', 'feature', 'high', 3, 'Users will be able to send a client a map of just the plots they picked.', '', 'Demo Meera', 5),
      ('gis', 'Measure distance between two plots', 'not_started', 'feature', 'medium', 3, null, 'Let people click two plots and read the distance between them.', null, 12),
      ('gis', 'Tidy up old map layers', 'not_started', 'other', 'low', 4, null, '', null, null),
      ('pulse', 'Weekly activity summary', 'completed', 'feature', 'urgent', 0, 'Team leads get one page showing what moved during the week.', '', 'Demo Ravi', null),
      ('pulse', 'Wrong totals on the first of the month', 'completed', 'bug_fix', 'high', 3, 'Monthly totals are now correct from the first day.', '', 'Demo Ravi', null),
      ('pulse', 'Alerts when activity drops suddenly', 'in_progress', 'feature', 'high', 2, 'Team leads will hear about a sudden drop the same day.', '', 'Demo Meera', 3),
      ('v2', 'New navigation', 'completed', 'improvement', 'medium', 4, 'Every section is now reachable from one menu.', '', 'Demo Meera', null),
      ('v2', 'Move existing customers to the new version', 'not_started', 'other', 'high', 2, null, 'Plan the order in which customers move and who tells them.', 'Demo Asha', 20),
      ('ai', 'Ask questions about a plot in plain language', 'in_progress', 'feature', 'high', 4, 'Users will be able to ask about ownership, size and zoning in their own words.', '', 'Demo Ravi', 9),
      ('voice', 'Voice notes in Hindi', 'completed', 'feature', 'medium', 5, 'Field staff can record notes in Hindi and read them back as text.', '', 'Demo Meera', null),
      ('voice', 'नोट्स को हिंदी में खोजें', 'not_started', 'improvement', 'medium', 1, null, 'फ़ील्ड टीम हिंदी में लिखकर पुराने नोट्स खोज सके।', null, null),
      ('draperu', 'Application form for the next cohort', 'in_progress', 'feature', 'high', 2, null, 'Applicants should be able to save and finish later.', 'Demo Asha', 6),
      ('draperu', 'Welcome email for mentors', 'completed', 'other', 'medium', 1, 'Mentors get their schedule and contacts in one message.', '', 'Demo Meera', null),
      ('landplan', 'Draw plot boundaries by hand', 'completed', 'feature', 'high', 2, 'Planners can sketch a boundary directly on the map.', '', 'Demo Ravi', null),
      ('landplan', 'Compare two layouts side by side', 'not_started', 'feature', 'medium', 1, null, 'Show both layouts at the same scale.', null, 14)
    ) as v (board, title, status, work_type, priority, days, outcome, description, owner, due)
  loop
    v_id := gen_random_uuid();
    perform set_config('app.import_event_time', (now() - interval '8 days' + r.n * interval '7 minutes')::text, true);
    insert into public.tasks (id, workspace_id, board_id, title, description, work_type, priority, outcome, assignee_id, due_date, position, created_at)
    select v_id, ws, b.id, r.title, r.description, r.work_type, r.priority, r.outcome, p.id,
           (now() at time zone tz)::date + r.due, r.n, now() - interval '8 days'
    from public.boards b left join public.people p on p.name = r.owner
    where b.slug = r.board;
    if r.status <> 'not_started' then
      perform set_config('app.import_event_time', (now() - r.days * interval '1 day' - r.n * interval '3 minutes')::text, true);
      update public.tasks set status = r.status where id = v_id;
    end if;
    perform set_config('app.import_event_time', '', true);
    if r.title like 'Export%' then
      insert into public.checklist_items (task_id, body, done, position) values
        (v_id, 'Agree what the map should show', true, 1), (v_id, 'Design the shared page', false, 2), (v_id, 'Try it with one client', false, 3);
      insert into public.comments (workspace_id, task_id, author_id, body)
        select ws, v_id, id, 'Clients mostly open these on their phones.' from public.people where name = 'Demo Meera';
    end if;
  end loop;
end $$;
