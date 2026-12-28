# Projects

Task boards for KONU (six boards), DraperU and Landplan, with a one-click PDF progress report written for people who don't follow the work day to day.

Next.js App Router, TypeScript, Tailwind CSS, dnd-kit, Motion and Supabase (Postgres and Realtime).

## Who can see it

**There is no sign-in. Anyone who can open the address can read and change everything**, including downloading reports. Before putting real work in it, limit who can reach the site, for example with [Vercel Deployment Protection](https://vercel.com/docs/deployment-protection), a VPN or an access proxy.

The database itself is closed. Browser keys have no access to any table or function. All reads and writes go through the app's server, which holds the secret key. Names on tasks and comments are labels people type in, not verified identities.

## Run it locally

Needs Node 22+ and Docker.

```bash
npm install
npm run db:start   # starts Supabase, applies migrations, creates the eight boards
npm run db:env     # writes .env.local for the local stack
npm run dev
```

`npm run db:demo` adds fictional tasks to an empty local database. `npm run db:reset` erases the local database and starts clean.

## Deploy

1. Create a Supabase project, then connect and set it up:

   ```bash
   npx supabase login
   npx supabase link --project-ref YOUR-PROJECT-REF
   npm run db:push
   ```

   `db:push` applies the migrations and the structure-only seed. It is safe to repeat: tasks and edited links are kept.

   If the Supabase project is shared with another app, `db:push` stops because it finds that app's migrations in the history. Apply new files from `supabase/migrations` through the SQL editor or the Supabase connector instead, and don't "repair" the other app's entries. Migrations here must only name this app's own tables and functions.
2. In Supabase, open **Realtime → Settings** and keep **Allow public access** on. Live updates send only "board X changed". If it is off, boards still refresh when you return to the tab and once a minute.
3. Import the repository in Vercel and add the variables from [`.env.example`](.env.example).
4. Turn on access protection, as described above.

The time zone for reports and due dates is `Asia/Kolkata`. To change it, edit `time_zone` in the `workspaces` table.

## How reports work

- **Finished work comes from history, not from the current board.** Each status change is recorded in the same transaction as the change, with the title, work type, priority and "What changed?" text at that moment. Renaming or archiving later doesn't alter past reports.
- Because of that, fill in **What changed?** before completing a task. To report corrected wording, move the task out of Completed and back.
- A task counts once, on the day it was last completed. If it was reopened and is still open at the end of the period, it is listed as reopened instead.
- **What's next** always shows open work at the moment of download, whatever dates were chosen. It uses "What changed?" if filled in, otherwise the first sentence of the description.
- Comments and checklists never appear.
- Titles print in Latin and Devanagari scripts. Emoji are removed, and other scripts are not covered by the bundled fonts.

History starts when the database is created. To import older work with verified dates, use a direct SQL connection and set the time inside a transaction:

```sql
begin;
select set_config('app.import_event_time', '2026-11-03T15:00:00+05:30', true); -- or 'unknown'
-- insert or update tasks here
commit;
```

Then move `workspaces.history_started_at` back to the earliest date you trust. Reports warn about periods before it.

## Checks

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run test:db    # needs the local database running
npm run build
```

## Where things are

| Path | What it holds |
| --- | --- |
| `supabase/migrations` | Tables, protection rules, history triggers, server functions |
| `supabase/seed.sql` | The fixed structure. `demo.sql` is separate and optional |
| `src/lib/server` | Database access, report content (`report.ts`) and PDF layout (`report-pdf.ts`) |
| `src/components/home` | Projects screen and the KONU expansion |
| `src/components/board` | Board, cards, drawer and saving |
| `src/app/globals.css` | Color, type and motion tokens. Stock Tailwind colors are removed |
