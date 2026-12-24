# Public MCP Server

The public, read-only MCP endpoint is served by the Vercel Function at `/api/mcp`.

The MCP SDK v2 requires Zod 4 schemas. The project keeps that package under the
`zod4` npm alias so it does not collide with optional Zod peer expectations from
the existing OpenAI SDK v4 dependency.
It exposes learning content already stored in `src/assets`; it does not read or
write a learner's private progress, Supabase rows, device identifiers, or AI keys.

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_learning_catalog` | List available levels, lesson counts, and entry counts. |
| `search_vocabulary` / `get_vocabulary_lesson` | Search vocabulary or retrieve one lesson. |
| `search_grammar` / `get_grammar_lesson` | Search grammar or retrieve one lesson (N2/N3). |
| `search_kanji` / `get_kanji_lesson` | Search kanji or retrieve one lesson (N2/N3/N4). |
| `search_adverb` / `get_adverb_lesson` | Search adverbs or retrieve one lesson (currently N3). |

Search checks all text fields, including nested examples, and returns the source
level and lesson for each result. Search limits are bounded to 1–50 results.

## MCP resource and prompt

- Resource: `jvocab://catalog`
- Prompt: `n2_daily_review` (optional `focus` argument)

## Local verification

The endpoint uses the Vercel Web Function interface and `mcp-handler` Streamable
HTTP transport. The function bundle explicitly includes the four learning-data
folders because the data loader resolves lesson paths at runtime.

## Security boundary

All registered tools are read-only. No tool accepts a user ID, device ID,
Supabase token, or arbitrary filesystem path. Personal progress and write tools
belong to the separately authenticated private endpoint planned for a later phase.
