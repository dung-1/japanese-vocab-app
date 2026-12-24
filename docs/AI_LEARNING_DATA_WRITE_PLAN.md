# AI Learning Data Write & Realtime Plan

> Status: **Planning only — no application code, database schema, secrets, or deployment changed.**
>
> Repository: `dung-1/japanese-vocab-app`  
> Planning branch: `feature/mcp-public-server`  
> Baseline commit inspected: `af05d5f4e2bbc30f4527c845e5cfa2a9c7506b0f`  
> Last reviewed: 2026-12-24

## 1. Purpose

Allow an authenticated AI client (for example ChatGPT or Claude connected to the remote MCP server) to add a learning entry to the **exact requested domain, JLPT level, and lesson**. The Angular application should receive newly added entries in real time without editing source JSON, committing, pushing, or redeploying for each content addition.

Initial write permission is **add-only**. AI must not update or delete existing entries.

The feature must preserve all existing learning flows and the existing JSON content.

## 2. Decisions and scope

### 2.1 Storage strategy: hybrid JSON + Supabase

- Keep the existing JSON files in `src/assets` as the canonical, version-controlled baseline.
- Store AI-added entries as JSONB payloads in a new Supabase table.
- Treat the Supabase rows as an append-only overlay on top of the baseline JSON.
- Do not attempt to write into the deployed Vercel filesystem or mutate files in `src/assets` at runtime.
- Do not migrate all existing learning data to Supabase in this project phase.

This keeps the learning-entry payload in JSON form while using a persistent database for runtime writes. A JSONB column is not a physical `.json` file; it is PostgreSQL's JSON document type.

### 2.2 Supported domains

The initial common contract covers:

- `grammar`
- `kanji`
- `vocabulary`
- `adverb`

The supported level and lesson combinations must be derived from the actual baseline catalog and validated on the server. Do not assume every domain supports every JLPT level. The inspected data loader currently declares different allowed levels per domain; the runtime catalog should be the final authority.

### 2.3 Add-only behavior

- Add new entries to existing lessons only in the first release.
- Do not create a new level or lesson through the AI write tool.
- Do not expose update or delete tools.
- Do not allow a caller-supplied ID to overwrite an existing row.
- Reject duplicate entries and invalid payloads with a clear error.
- If an entry needs correction after insertion, handle it through a separately designed, authenticated administrator workflow in a later phase. Do not silently edit or delete it through the add-only MCP tool.

## 3. Existing architecture inspected

The following facts were checked on `feature/mcp-public-server` at baseline commit `af05d5f4e2bbc30f4527c845e5cfa2a9c7506b0f`:

### 3.1 MCP endpoint

- Remote MCP endpoint: `/api/mcp`, implemented in `api/mcp.ts`.
- Uses `mcp-handler` and Zod 4 through the `zod4` package alias.
- Exposes nine read tools:
  - `get_learning_catalog`
  - `search_vocabulary`
  - `get_vocabulary_lesson`
  - `search_grammar`
  - `get_grammar_lesson`
  - `search_kanji`
  - `get_kanji_lesson`
  - `search_adverb`
  - `get_adverb_lesson`
- Exposes resource `jvocab://catalog` and prompt `n2_daily_review`.
- `docs/MCP_PUBLIC.md` describes this endpoint as public and read-only.

**Requirement:** preserve these nine tools and their existing input/output behavior. Add write capability only after a separate authentication gate is implemented and tested. Never turn the current public read endpoint into an unauthenticated write endpoint.

### 3.2 Baseline learning data

The MCP data loader is `api/_lib/mcp/learning-data.ts`. It reads the JSON assets from these directories:

| Domain | Current asset directory |
| --- | --- |
| Vocabulary | `src/assets/vocab-data` |
| Grammar | `src/assets/grammar` |
| Kanji | `src/assets/kanji-words-data` |
| Adverb | `src/assets/adverb-data` |

The loader validates domain-specific allowed levels, lists existing lesson files, and caches lesson contents in memory. It currently reads baseline JSON only.

**Requirement:** retain baseline reads and add a separate dynamic-overlay read path. Do not write Supabase additions into the in-memory baseline cache.

### 3.3 Existing Supabase integration

The Angular application already depends on `@supabase/supabase-js`. `src/app/ai/services/supabase-chat.service.ts` initializes a Supabase client in the browser and uses it for `chat_sessions` and `chat_messages`. It attaches an `x-device-id` header for the existing chat-history RLS behavior.

**Important security boundary:** the existing device ID is not authentication for AI write operations. Do not trust it as proof that an MCP caller is authorized. Do not put a Supabase service-role key or MCP write secret in Angular environment files or browser code. Reuse the existing project URL and publishable/anon client configuration for browser-side read/realtime only, subject to verified RLS policies.

### 3.4 Existing grammar service and cache

`src/app/grammar/services/grammar.service.ts` currently loads static lesson JSON and caches the result in localStorage using keys such as `grammar-N2-lesson5`. `preloadAll()` also fills those cache entries.

**Requirement:** implement a versioned/invalidatable cache strategy before enabling realtime. An old localStorage entry must not hide a newly inserted Supabase row. The same approach should be applied consistently to other domains when their services are inspected during implementation.

### 3.5 Existing grammar model

`src/app/grammar/models/grammar.model.ts` defines a structured `GrammarItem` with `id`, `domain`, `pattern`, `meaning`, `connection`, `core_nuance`, `mnemonic`, `examples`, and `ai_ollama_prompt_hint`.

**Requirement:** preserve the existing domain-specific item shape. Do not force grammar, kanji, vocabulary, and adverb into one lossy shared shape. Use a common envelope for routing and metadata, with domain-specific payload validation.

## 4. Target architecture

```text
ChatGPT / Claude (authenticated MCP client)
                 |
                 | MCP Streamable HTTP
                 v
       Vercel /api/mcp (MCP server)
       - existing 9 read tools unchanged
       - add_* write tools behind auth
       - validates domain / level / lesson / payload
       - performs duplicate checks
       - inserts through server-only Supabase client
                 |
                 v
       Supabase PostgreSQL
       - learning_entry_additions (JSONB payload)
       - constraints / indexes / RLS
       - Realtime publication for INSERT events
                 |
          +------+------+
          |             |
          v             v
     Angular PC     Angular mobile
     baseline JSON  baseline JSON
          + dynamic Supabase additions
          + realtime INSERT subscription
```

The Angular app continues to read baseline JSON from its deployed assets. It separately fetches the additions for the requested lesson, merges them, and subscribes to INSERT events for that lesson (or to a filtered domain/level/lesson stream where supported).

## 5. Database design

Create a new table, tentatively named `learning_entry_additions`.

| Column | Suggested type | Purpose |
| --- | --- | --- |
| `id` | UUID primary key | Database row identity |
| `domain` | TEXT | `grammar`, `kanji`, `vocabulary`, `adverb` |
| `level` | TEXT | JLPT level |
| `lesson` | INTEGER | Existing lesson number |
| `entry_id` | TEXT | Stable ID embedded in the payload |
| `normalized_key` | TEXT | Domain-specific duplicate key |
| `payload` | JSONB | Full domain-specific JSON entry |
| `created_at` | TIMESTAMPTZ | Server-generated creation time |
| `created_by` | TEXT | Trusted server-side actor label / identity |
| `source` | TEXT | For example `mcp` |
| `schema_version` | INTEGER | Payload contract version |

### 5.1 Constraints and indexes

- Check `domain` against the four supported values.
- Check `lesson > 0`.
- Require non-empty `entry_id`, `normalized_key`, and JSON object `payload`.
- Unique constraint on `(domain, level, lesson, entry_id)`.
- Unique constraint on `(domain, level, lesson, normalized_key)` to prevent obvious duplicate additions within the same lesson.
- Index `(domain, level, lesson, created_at)` for lesson reads and realtime reconciliation.
- Generate IDs on the server, not from AI input.
- Domain-specific normalization must be deterministic. For example, grammar uses a normalized pattern; vocabulary and kanji use their canonical headword/character key. The exact key must be confirmed against each existing schema before implementation.

### 5.2 RLS and access boundaries

- Enable RLS.
- Browser clients may SELECT only rows intended to be visible as learning content.
- Browser clients must not INSERT, UPDATE, or DELETE.
- The MCP server uses a server-only credential for insertion after authenticating the MCP caller.
- Never expose the Supabase service-role key in `environment.ts`, `environment.prod.ts`, frontend bundles, logs, or repository files.
- Verify the actual existing chat-history RLS policies before adding policies; do not alter `chat_sessions` or `chat_messages` policies as part of this feature.
- Supabase Realtime must respect the SELECT visibility policy for browser subscribers.

## 6. MCP write API design

### 6.1 Tool strategy

Prefer four explicit, domain-specific tools over one permissive generic write tool:

- `add_grammar_entry`
- `add_kanji_entry`
- `add_vocabulary_entry`
- `add_adverb_entry`

Each tool accepts:

- `level`
- `lesson`
- `entry` with the exact existing domain schema

Why four tools: each domain has a different schema and different required fields. Explicit tools make the contract clearer to AI clients, enable precise validation, and avoid accepting arbitrary JSON for all domains.

The four tools share one internal insertion service so authorization, lesson validation, duplicate handling, ID generation, persistence, and error mapping are implemented once.

### 6.2 Server-side validation flow

For every add request:

1. Authenticate the MCP caller before any write operation.
2. Validate the domain-specific input schema.
3. Confirm the requested level is supported by that domain.
4. Confirm the requested lesson exists in the baseline catalog.
5. Validate required fields and nested structures for the domain.
6. Normalize the domain-specific duplicate key.
7. Check the baseline JSON and existing Supabase additions for duplicates.
8. Generate a stable server-side entry ID using a documented convention.
9. Insert the JSONB payload and metadata in one database operation.
10. Return the saved entry, domain, level, lesson, generated ID, and creation timestamp.

The database unique constraints are the final protection against concurrent duplicate requests. A pre-insert query alone is not sufficient.

### 6.3 Target ID convention

Use a collision-resistant ID that identifies the location and origin, for example:

`N2-GRAMMAR-L05-AI-<short-unique-suffix>`

The final convention should be implemented centrally and covered by tests. Do not use array position as an ID.

### 6.4 Tool annotations

Write tools must be marked as non-read-only. Their descriptions must state clearly that they add a new entry and cannot modify or delete existing content.

### 6.5 Authentication decision

The current public MCP endpoint is read-only. A write tool must not be exposed until authentication is working end-to-end.

Preferred options, in order:

1. OAuth or the supported authenticated remote-MCP connection flow, if the target AI clients support the required configuration.
2. For a personal, single-user first release, a high-entropy dedicated MCP write bearer token stored only in the MCP client's secret configuration and Vercel server environment.

If using a bearer token:
- Store the expected token in a Vercel environment variable such as `MCP_WRITE_TOKEN`.
- Keep the Supabase service-role key in a separate server-only environment variable.
- Compare credentials safely and reject missing/invalid credentials.
- Never put either secret in source code, Markdown examples, browser configuration, or logs.
- Document token rotation and revocation.
- Confirm how `mcp-handler` exposes request authorization before implementation; do not assume a request header is available inside a tool callback without checking the framework API.

The authentication mechanism must be compatible with the chosen ChatGPT and Claude remote MCP client configuration. Do not weaken authentication just to make a connection succeed.

## 7. Angular data composition and realtime

### 7.1 Shared data access contract

Introduce a reusable learning-data additions service (or equivalent) responsible for:

- Fetching additions by `domain + level + lesson`.
- Mapping JSONB payloads to the existing domain model.
- Merging baseline and dynamic entries.
- Deduplicating by stable ID.
- Subscribing to realtime INSERT events.
- Unsubscribing when the lesson view is destroyed or changed.
- Handling reconnects and re-fetching to recover missed events.

Do not put Supabase table queries separately in each UI component.

### 7.2 Merge rules

- Baseline entries remain unchanged.
- Additions are appended after baseline entries by default.
- Preserve a stable order using `created_at` and/or an explicit sequence field if the UI requires deterministic order.
- Deduplicate by stable ID.
- Do not let an addition overwrite a baseline item.
- If a duplicate is detected against baseline or another addition, reject it at insertion time and also guard against it in the client merge.

### 7.3 Cache invalidation

The current grammar localStorage cache must not be treated as the complete lesson after this feature ships.

Recommended behavior:
- Cache only the baseline JSON, or store baseline and additions separately.
- Do not persist a merged list indefinitely without a version/revalidation rule.
- On lesson load, fetch additions from Supabase and merge with baseline.
- After a realtime INSERT, update the in-memory lesson state and invalidate/update the relevant cache.
- On reconnect or app resume, re-fetch additions to recover any missed event.
- Keep quiz and flashcard consumers using the same merged lesson stream so newly added entries become available consistently.

### 7.4 Realtime behavior

- Subscribe only while the relevant lesson is open where practical.
- Filter events by domain, level, and lesson if supported by the Supabase Realtime client and publication configuration.
- On INSERT, validate the event shape, map the payload, deduplicate, and update the displayed lesson.
- On UPDATE or DELETE, no write path is expected in this phase; do not add editing/deletion behavior.
- Show a non-blocking connection state if realtime disconnects; the user should still be able to manually refresh/fetch.
- Realtime is a notification channel, not the source of truth. Supabase remains the source of truth for additions.

## 8. Maintainability and extensibility

### 8.1 Suggested code organization

Final paths should follow the existing repository conventions, but aim for a clear separation:

```text
api/
  mcp.ts
  _lib/
    learning-data/
      catalog.ts
      schemas/
        grammar.schema.ts
        kanji.schema.ts
        vocabulary.schema.ts
        adverb.schema.ts
      additions/
        repository.ts
        validation.ts
        duplicate-key.ts
        id-generator.ts
        supabase-admin.ts
    mcp/
      learning-data.ts

src/app/
  shared/
    services/
      learning-additions.service.ts
  grammar/
    services/grammar.service.ts
  kanji/
    services/...
  vocabulary/
    services/...
  adverb/
    services/...

supabase/
  migrations/
    <timestamp>_create_learning_entry_additions.sql

docs/
  AI_LEARNING_DATA_WRITE_PLAN.md
  MCP_PUBLIC.md
```

Do not create duplicate Supabase clients in multiple services if the project already has a suitable shared client abstraction. Inspect and reuse existing conventions safely.

### 8.2 Schema versioning

- Keep each domain's payload schema explicit and typed.
- Add a `schema_version` to the stored envelope/metadata.
- Validate older records through a compatibility mapper if a domain model evolves.
- Do not silently discard unknown fields unless the domain schema intentionally strips them.
- Add migration notes when a payload schema changes.

### 8.3 Documentation

Update `docs/MCP_PUBLIC.md` after implementation to distinguish public read capabilities from authenticated write capabilities. Add the SQL migration, environment variable names (never values), tool contracts, test instructions, and operational recovery steps.

## 9. Implementation phases and acceptance criteria

### Phase 0 — Baseline and safety audit

Tasks:
- Confirm the branch head has not changed since this plan was written.
- Inspect all four domain models and representative JSON lesson files.
- Inspect existing Supabase chat schema, RLS policies, and current project client initialization.
- Inspect Vercel function request/auth handling and current MCP transport behavior.
- Inspect the Angular services/components that consume grammar, kanji, vocabulary, and adverb lesson data.
- Record the current test/build baseline.

Acceptance:
- Exact supported domain-level-lesson combinations are documented.
- Existing RLS behavior for chat history is understood and will remain untouched.
- No secrets are exposed.
- Existing build/test baseline is recorded.

### Phase 1 — Database migration

Tasks:
- Write a versioned SQL migration for `learning_entry_additions`.
- Add constraints, indexes, and RLS.
- Add SELECT policy for intended learning-content visibility.
- Keep browser INSERT/UPDATE/DELETE denied.
- Enable Realtime publication for INSERT notifications.
- Verify policies and publication in the Supabase project.

Acceptance:
- Valid JSONB can be inserted by an authorized server-side test.
- Browser anon client cannot write.
- Browser client can read only intended visible additions.
- Realtime subscriber receives a test INSERT.
- Existing chat history remains functional.

### Phase 2 — Shared server-side write service

Tasks:
- Add server-only Supabase admin client using environment variables.
- Implement catalog validation and domain-specific schemas.
- Implement duplicate normalization and server-generated IDs.
- Implement insert repository with typed results and safe error mapping.
- Add unit tests for each domain and failure case.

Acceptance:
- Each domain accepts a valid entry only for an existing level and lesson.
- Invalid fields, unsupported level, missing lesson, and duplicates are rejected.
- Concurrent duplicate inserts are prevented by database constraints.
- No update/delete repository method is exposed to the MCP tools.

### Phase 3 — Authenticated MCP tools

Tasks:
- Keep the existing nine read tools unchanged.
- Add four domain-specific add tools.
- Add authentication only for write operations (or a separate authenticated write endpoint if transport constraints require it).
- Return useful success and validation errors without leaking secrets or internal database details.
- Update MCP documentation and tests.

Acceptance:
- Existing public read-only MCP behavior still works.
- Unauthenticated write requests fail.
- Authenticated valid additions persist.
- The AI caller cannot update/delete existing data.
- Tool descriptions clearly specify the target domain, level, and lesson.

### Phase 4 — Angular dynamic overlay

Tasks:
- Add shared additions data service.
- Update each domain service to combine static JSON and Supabase additions.
- Resolve localStorage cache staleness.
- Keep existing models and learning components compatible.
- Ensure quizzes, flashcards, search, lesson counts, and catalog views handle additions where relevant.

Acceptance:
- Existing static lessons render exactly as before when there are no additions.
- Added entries render in the requested lesson only.
- No duplicate rows appear.
- Existing study progress and chat history are unaffected.
- All four domains use the same shared data-access pattern.

### Phase 5 — Realtime synchronization and resilience

Tasks:
- Subscribe to lesson-specific INSERT events.
- Update the open lesson without a page reload.
- Unsubscribe on lesson change/component destruction.
- Re-fetch after reconnect/app resume.
- Add tests for event duplication, missed events, stale cache, and two simultaneous clients.

Acceptance:
- Add through MCP on one client and observe the open Angular lesson update on another client.
- No manual reload is needed while the realtime connection is healthy.
- Refresh/reopen still returns the new entry from Supabase.
- Disconnecting realtime does not break normal lesson loading.

### Phase 6 — End-to-end verification and release

Tasks:
- Run unit tests, Angular tests, type checks, and production build.
- Test all existing learning features.
- Test add-only security and invalid requests.
- Deploy to Vercel Preview first.
- Verify Supabase policies and realtime on the Preview deployment.
- Verify the MCP endpoint from the actual target AI clients.
- Only merge to the production branch after explicit user review/approval.

Acceptance:
- No regression in existing features.
- No secrets in repository or browser bundle.
- Preview tests pass.
- User approves before production merge/deploy.

## 10. Test matrix

| Scenario | Expected result |
| --- | --- |
| Add grammar to N2 lesson 5 | Entry appears only in grammar N2 lesson 5 |
| Add kanji to N2 lesson 5 | Entry appears only in kanji N2 lesson 5 |
| Add vocabulary to N2 lesson 5 | Entry appears only in vocabulary N2 lesson 5 |
| Add adverb to a supported lesson | Entry appears only in that adverb lesson |
| Unsupported level for domain | Rejected |
| Non-existent lesson | Rejected |
| Missing required domain field | Rejected |
| Duplicate of baseline entry | Rejected |
| Duplicate of existing addition | Rejected |
| Two simultaneous identical additions | At most one succeeds |
| Unauthenticated MCP write | Rejected |
| Browser direct INSERT | Rejected by RLS |
| Attempt to update/delete via MCP | No such tool / operation available |
| Realtime INSERT while lesson open | UI updates without reload |
| Realtime disconnected | Fetch/reopen still shows saved data |
| Existing JSON lesson without additions | Behaves as before |
| Existing chat history | Behaves as before |

## 11. Operational and rollback plan

- Database migration is additive: it creates a new table and does not alter existing chat tables.
- Keep the original JSON assets untouched.
- If the new feature must be disabled, remove/disable the authenticated MCP write tools and stop the Angular additions subscription; existing baseline JSON lessons continue to work.
- Do not drop the additions table during rollback. Preserve user-created content.
- If a faulty addition is discovered, do not silently delete it under the add-only policy. A later admin moderation workflow should define quarantine/hide/restore semantics with an audit trail.
- Rotate the MCP write credential immediately if it is exposed.
- Keep database backups and migration history.

## 12. Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Existing localStorage cache hides new entries | Separate baseline cache from dynamic additions and invalidate on INSERT |
| AI adds to the wrong lesson | Require explicit domain, level, lesson; validate against catalog; echo destination in tool result |
| Duplicate content | Domain-specific normalized key plus database unique constraint |
| Malformed AI-generated JSON | Strict per-domain schema validation |
| Public MCP endpoint becomes writable | Authenticate before all write operations; keep read tools compatible |
| Service-role key leaks to browser | Server-only environment variable and server-side client |
| Realtime event missed | Re-fetch on reconnect and lesson reopen |
| Domain models evolve | Versioned payload schema and compatibility mapping |
| Existing features regress | Baseline tests and phase-by-phase acceptance checks |

## 13. Explicit non-goals for this release

- Editing existing entries through AI.
- Deleting existing entries through AI.
- Creating new lessons or JLPT levels through AI.
- Replacing the source JSON repository.
- Migrating all historical learning content to Supabase.
- Reworking AI chat history or its existing RLS policies.
- Deploying directly to production without Preview verification and user approval.

## 14. First implementation action

Before writing SQL or changing application code, perform Phase 0 in full:

1. Re-check the branch head and repository status.
2. Inspect representative JSON files and model types for all four domains.
3. Inspect the existing Supabase chat tables and RLS policies without modifying them.
4. Inspect Angular lesson-loading and caching paths for all four domains.
5. Record the build/test baseline.

Only after Phase 0 is complete should implementation begin. Ask for any required Supabase dashboard access or SQL execution from the user at the exact step where it is needed. Do not request or store service-role keys in chat.
