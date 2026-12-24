# Phase 3 — Angular learning additions reader

## Goal

Keep the version-controlled JSON files as the baseline learning dataset and
append AI-created records from Supabase at runtime. The browser uses only the
existing Supabase public/anon key. The service-role key and MCP write token
remain server-only and are never referenced by Angular.

## Implementation

- `src/app/services/learning-additions.service.ts` is the shared browser reader.
- It selects only `entry_id`, `payload`, and `created_at` from
  `public.learning_entry_additions`, filtered by domain, level, and lesson.
- It subscribes to INSERT events for the selected domain and filters the
  received rows by level and lesson in the callback.
- It merges entries by normalized identity:
  - vocabulary: `kanji`
  - kanji: `kanji`
  - grammar: `pattern`
  - adverb: `word`
- Existing JSON entries take precedence; an addition with an already-present
  normalized identity is ignored.
- Realtime subscriptions are stopped when a lesson changes or its component is
  destroyed.
- If the table is not yet available or SELECT is denied, the service logs a
  warning and leaves the JSON baseline usable.

## Integrated learning areas

- Vocabulary lesson layout
- Kanji lesson layout
- Grammar lesson service and layout
- Adverb lesson component

Grammar, vocabulary, kanji, and adverb screens now load the baseline lesson,
fetch Supabase additions, merge them, and listen for new inserts for the
currently selected lesson.

## Security boundaries

- Angular uses `environment.supabase.url` and the existing public
  `environment.supabase.anonKey`.
- No service-role key or MCP write token is included in Angular code.
- The browser performs SELECT only. It does not INSERT, UPDATE, or DELETE
  learning additions.
- Supabase RLS must permit SELECT for anon/authenticated and deny browser
  writes, as defined by the Phase 1 migration.

## Operational prerequisites and limitations

1. Apply the Phase 1 migration to the intended Supabase project.
2. Confirm the table is in the `supabase_realtime` publication.
3. Confirm the SELECT policy is active for the public client.
4. Test with a real insert through an authenticated MCP write tool and verify
   the selected lesson updates in a second browser/device.
5. Test that anonymous browser INSERT/UPDATE/DELETE requests are rejected.

The migration has not been applied by this code change. Until it is applied,
the application should continue showing JSON baseline content; Supabase
addition reads and Realtime cannot work.

The repository connector cannot run the Angular build or Karma tests, so no
build/test pass is claimed. Run `npm ci`, `npm test -- --watch=false`, and
`npm run build` in the local project before deployment.
