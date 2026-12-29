---
name: matters
description: Use when someone asks what is still open, wants to track a decision, or needs to review or change a matter. A matter is a question or commitment worth following across conversations. Covers the bundled CLI for conversations and automations.
---

# Matters

A matter is a question or commitment worth following across conversations. A refund claim is one matter. The receipt, a call to the carrier, and a payment confirmation are evidence or developments in that same matter.

People and automations use the same notebook. Keep the summary current, record significant changes in dated notes, and keep resolved matters closed so an old message doesn't bring them back. Reopen one only when new evidence changes the outcome.

## How matters appear in memory

The CLI stores each workspace’s notebook in `.matters/matters.json`. After every change, it rebuilds `memory/matters.md` with both open and closed matters. If the memory backend indexes workspace Markdown, a search can surface a past decision even after the matter is closed.

Use search to find a matter, then run `node "{baseDir}/scripts/matters.cjs" show <id>` to check its current state. The search index may lag behind the notebook. Make changes through the CLI. The next export overwrites any edits to the Markdown file.

## Link to a matter

Users can view and manage matters in **Pages → Matters** in the OpenClaw Control UI. After a successful create or change (including a note, snooze, closure, or reopening), link the matter’s title in your confirmation. Use the agent ID for the workspace you wrote to and the `id` returned by the command, not the title or revision.

Append `/plugin?plugin=matters&id=notebook&p.workspace=<agent-id>&p.matter=<matter-id>` to the user’s Control UI base URL. Keep any base path, remove the trailing slash, query and fragment, and URL-encode each parameter value. Never share a pairing link or token. If you don’t know a reachable base URL, give the navigation path, workspace and matter ID instead of guessing.

Example: Updated [Train refund](https://openclaw.example.org/plugin?plugin=matters&id=notebook&p.workspace=main&p.matter=refund).

## Using the CLI

Run `node "{baseDir}/scripts/matters.cjs"` from the root of the intended agent workspace. Use this bundled script for every command. Commands return JSON.

### Find an existing matter

```sh
node "{baseDir}/scripts/matters.cjs" list --status open
node "{baseDir}/scripts/matters.cjs" list
node "{baseDir}/scripts/matters.cjs" tags --status open
node "{baseDir}/scripts/matters.cjs" list --tag travel
node "{baseDir}/scripts/matters.cjs" show refund
```

Check closed records before creating a new one. Reuse existing tags where possible. A list returns `{"count":0,"matters":[]}` when nothing matches. Use `list --review` for scheduled reviews and `list --due` for deadlines. Both include today and earlier, excluding undated items.

### Create a matter

Pipe a JSON object to the command. Provide a title, a current summary, and at least one source. A source needs a label. Add a date and a link when available.

```sh
printf '%s\n' '{"id":"refund","title":"Train refund","summary":"The carrier accepted the claim.","sources":[{"label":"Claim confirmation"}],"tags":["travel"]}' | node "{baseDir}/scripts/matters.cjs" add
```

The response is the full matter, starting at revision 1. You can omit the ID to generate one. For a known resolution, set `status` to `closed` and supply `closed_reason`.

### Attributing changes

`sources` lists the evidence behind a matter. `by.source` describes what prompted this particular edit. For example, if the user confirms a refund in chat, keep the receipt in `sources` and use `conversation` for the edit.

Use these labels consistently when they fit. The CLI also accepts custom labels.

- `conversation`: the user provided information in a direct exchange.
- `discovery`: a review of conversations, memory, or connected services surfaced the change.
- `automation`: a scheduled or event-driven workflow made the change.
- `cli`: someone edited the notebook manually from a terminal.
- `import`: the change came from an existing dataset.

Include `by` in the JSON you send to the CLI. Set `by.source` and include `agent`, `session_id`, or `session_url` when known. The CLI saves `by` as `updated_by`. If you omit `by`, it records `{"source":"cli"}`, even when an agent made the edit.

### Understanding revisions

Each matter has its own `revision`. The CLI sets it to 1 on creation. For every subsequent change, pass the **current** revision from `node "{baseDir}/scripts/matters.cjs" show <id>` or the last successful write. The CLI checks that it still matches, increments it by one, and returns the updated matter. The number protects against stale writes. It does not store earlier versions.

Suppose two agents read revision 3 of a trip. One records a flight booking, creating revision 4. The other tries to record a hotel booking using revision 3. The CLI rejects the second write without changing the matter:

```text
Revision conflict: reload the matter before writing
```

Read the matter again. If the hotel booking is still missing, incorporate it without losing the flight details and submit the change with `"revision": 4`. The CLI returns revision 5. If the new information is already there, skip the write.

### Record a change

```sh
printf '%s\n' '{"revision":1,"changes":{"waiting_for":"Bank transfer","review_on":"2027-01-08"}}' | node "{baseDir}/scripts/matters.cjs" update refund
printf '%s\n' '{"revision":2,"text":"The carrier confirmed payment.","by":{"source":"conversation","agent":"main"}}' | node "{baseDir}/scripts/matters.cjs" note refund
```

An update replaces only the supplied fields, including entire arrays. Preserve existing sources. A note appends an entry dated today unless you supply `date`. Leave `next_action`, `waiting_for`, `review_on`, and `due_on` null when unknown. Reserve `due_on` for a confirmed deadline.

### Defer, close, or reopen

```sh
printf '%s\n' '{"revision":3,"until":"2030-01-10"}' | node "{baseDir}/scripts/matters.cjs" snooze refund
printf '%s\n' '{"revision":4,"reason":"Payment received."}' | node "{baseDir}/scripts/matters.cjs" close refund
printf '%s\n' '{"revision":5}' | node "{baseDir}/scripts/matters.cjs" reopen refund
```

Snoozing moves the review to a future date without changing the deadline. Closing clears outstanding actions, waits, and dates. Reopening preserves the previous reason in a note.

### Check the notebook

`node "{baseDir}/scripts/matters.cjs" validate` checks the registry. Use `node "{baseDir}/scripts/matters.cjs" export` to rebuild `memory/matters.md` from it.

See [examples](references/examples.md) for complete scenarios and borderline cases.
