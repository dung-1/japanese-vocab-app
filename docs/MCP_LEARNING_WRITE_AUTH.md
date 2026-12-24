# MCP Learning Write Authentication

The MCP endpoint keeps its existing read tools public. The four learning write
tools require a separate bearer token that grants the application-defined
`learning:write` scope.

## Required server environment variables

Configure these as server-side environment variables in Vercel (and in the
local server environment when testing):

- `SUPABASE_URL`: the Supabase project URL.
- `SUPABASE_SERVICE_ROLE_KEY`: the Supabase service-role secret. This must
  never use an Angular environment file, a `NEXT_PUBLIC_*`/`VITE_*` variable,
  or any other browser-exposed configuration.
- `MCP_LEARNING_WRITE_TOKEN`: a high-entropy private bearer token used only
  by trusted MCP clients that are allowed to add learning entries.

Generate a token locally, for example:

```bash
openssl rand -hex 32
```

Set the generated value directly in the server environment's secret settings.
Do not commit it, paste it into source code, add it to a client config checked
into Git, or send it in chat. Rotate it by replacing the environment variable
and updating the trusted MCP client's secret at the same time.

## Authorization behavior

- Requests without a valid bearer token can continue using the existing
  read-only tools.
- A request with the configured bearer token receives the
  `learning:write` scope.
- `add_vocabulary_entry`, `add_grammar_entry`, `add_kanji_entry`, and
  `add_adverb_entry` check that scope before calling the insert service.
- A missing or incorrect token does not grant write access.
- The write service uses the service-role key only on the server and only
  inserts rows into `learning_entry_additions`.

Send the token as an HTTP bearer token:

```http
Authorization: Bearer <MCP_LEARNING_WRITE_TOKEN>
```

## Important deployment prerequisite

The migration
`supabase/migrations/202612240001_create_learning_entry_additions.sql`
must be reviewed and applied to the intended Supabase project before write
tools can succeed. This code change does not run the migration or deploy the
Vercel project.
