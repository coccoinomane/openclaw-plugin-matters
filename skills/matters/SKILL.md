---
name: matters
description: Use when someone asks what is still open, wants to track a decision, or needs to review or change a matter. A matter is a question or commitment worth following across conversations. Covers the openclaw matters CLI for conversations and automations.
---

# Matters

A matter is a question or commitment worth following across conversations. A refund claim is one matter. The receipt, a call to the carrier, and a payment confirmation are evidence or developments in that same matter.

People and automations use the same notebook. Keep the summary current, record significant changes in dated notes, and keep resolved matters closed so an old message doesn't bring them back. Reopen one only when new evidence changes the outcome.

## How matters appear in memory

The CLI stores each workspace’s notebook in `.matters/matters.json`. After every change, it rebuilds `memory/matters.md` with both open and closed matters. If the memory backend indexes workspace Markdown, a search can surface a past decision even after the matter is closed.

Use search to find a matter, then run `openclaw matters show <id>` to check its current state. The search index may lag behind the notebook. Make changes through the CLI. The next export overwrites any edits to the Markdown file.

## Using the CLI

Run `openclaw matters` from the root of the intended agent workspace. Commands return JSON.

### Find an existing matter

```sh
openclaw matters list
openclaw matters tags --status open
openclaw matters list --tag travel
openclaw matters show refund
```

Check closed records before creating a new one. Reuse existing tags where possible. A list returns `{"count":0,"matters":[]}` when nothing matches. Use `list --review` for scheduled reviews and `list --due` for deadlines. Both include today and earlier, excluding undated items.

### Create a matter

Pipe a JSON object to the command. Provide a title, a current summary, and at least one source. A source needs a label. Add a date and a link when available.

```sh
printf '%s\n' '{"id":"refund","title":"Train refund","summary":"The carrier accepted the claim.","sources":[{"label":"Claim confirmation"}],"tags":["travel"]}' | openclaw matters add
```

The response is the full matter, starting at revision 1. You can omit the ID to generate one. For a known resolution, set `status` to `closed` and supply `closed_reason`.

### Record a change

Use the latest revision from `show` or the last successful write. On a conflict, read the matter again and reconcile the changes before retrying. Include `by` to identify the source of the edit, for example `{"source":"conversation","agent":"main"}`. Add `session_id` or `session_url` when known. Without `by` the CLI records `{"source":"cli"}`.

```sh
printf '%s\n' '{"revision":1,"changes":{"waiting_for":"Bank transfer","review_on":"2027-01-08"}}' | openclaw matters update refund
printf '%s\n' '{"revision":2,"text":"The carrier confirmed payment."}' | openclaw matters note refund
```

An update replaces only the supplied fields, including entire arrays. Preserve existing sources. A note appends an entry dated today unless you supply `date`. Leave `next_action`, `waiting_for`, `review_on`, and `due_on` null when unknown. Reserve `due_on` for a confirmed deadline.

### Defer, close, or reopen

```sh
printf '%s\n' '{"revision":3,"until":"2030-01-10"}' | openclaw matters snooze refund
printf '%s\n' '{"revision":4,"reason":"Payment received."}' | openclaw matters close refund
printf '%s\n' '{"revision":5}' | openclaw matters reopen refund
```

Snoozing moves the review to a future date without changing the deadline. Closing clears outstanding actions, waits, and dates. Reopening preserves the previous reason in a note.

### Check the notebook

`openclaw matters validate` checks the registry. Use `openclaw matters export` to rebuild `memory/matters.md` from it.

See [examples](references/examples.md) for complete scenarios and borderline cases.
