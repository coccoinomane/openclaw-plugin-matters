# OpenClaw Matters

Give your assistant a way to keep track of what matters to you.

OpenClaw memory helps your assistant recall past conversations and information. Matters complements that memory with a record of where things stand, what changed, and when to follow up. A matter might be a client proposal, a pending refund, or a family decision.

In a conversation, ask “What am I waiting for from my clients?” or say “The refund arrived. Close that one.” A weekly review can use the same records to find approaching deadlines and skip resolved issues. You decide which automations to run.

## What's included

- **`matters` skill:** teaches your assistant when to open, update, and close a matter. Dated notes preserve decisions as the situation changes.
- **`matters-discovery` skill:** on request, looks for candidates in past conversations, memory, and connected services. You review the findings before anything is saved. To tailor discovery to your own sources and priorities, put a skill of the same name in your workspace.
- **`openclaw matters` CLI:** lets people and scripts read and update the same notebook using JSON. Revision checks prevent one writer from silently overwriting another's changes.

## Get started

From the plugin source directory, run `npm ci`, `npm run build`, then `openclaw plugins install --link .`. Enable the plugin and allow both skills where required by your OpenClaw policy.

The assistant uses the Node.js script bundled with the skill. Both entry points share the same commands and notebook. The script reads workspace paths and the default time zone from openclaw.json (JSON5). Set OPENCLAW_CONFIG_PATH for a nonstandard file. Specify workspace paths directly: the script does not expand configuration includes or environment references.

For terminal use, run these commands from the root of the intended agent workspace:

```sh
printf '%s\n' '{"id":"refund","title":"Train refund","summary":"The carrier accepted the claim.","tags":["travel"],"sources":[{"label":"Claim confirmation"}]}' | openclaw matters add
openclaw matters list --status open
printf '%s\n' '{"revision":1,"text":"The carrier confirmed payment."}' | openclaw matters note refund
printf '%s\n' '{"revision":2,"reason":"Payment received."}' | openclaw matters close refund
```

Use `openclaw matters --help` for all commands.

## JSON input and output

Pipe one JSON object to stdin for `add`, `update`, `note`, `snooze`, `close`, and `reopen`. Pass the matter ID as a separate argument except when creating a matter. For edits, use the latest `revision` returned by `show` or your last write.

Append `--schema` to any command to inspect its JSON Schemas without reading stdin or opening the notebook. No ID is needed.

```sh
openclaw matters update --schema
openclaw matters add --schema | jq .input.required
openclaw matters list --schema | jq .output
```

`inputSource` tells you whether `input` describes JSON on stdin, CLI flags, or no input. `arguments` describes positional arguments. `output` describes a successful response and `error` describes a command error. The CLI checks live constraints such as revision conflicts when you run the command.

## Storage

Each workspace has its own `.matters/matters.json`. Every write also refreshes `memory/matters.md` so memory backends that index workspace Markdown can find both open and closed matters. Keep both files private. Agents sharing a workspace share its notebook.
