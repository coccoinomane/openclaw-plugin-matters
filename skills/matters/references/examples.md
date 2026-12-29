# Examples

These are inputs for `node "{baseDir}/scripts/matters.cjs" add`. The CLI supplies the revision, timestamps, and defaults. Use real dates and sources in place of these examples.

## A client proposal

The proposal, the follow-up, and the decision belong to one matter. A useful next action describes what to do, not just who to contact.

```json
{
  "id": "training-proposal",
  "title": "Training proposal for the engineering team",
  "summary": "The client requested two half-day workshops for a team of twelve.",
  "next_action": "Draft an outline and estimate the cost of each workshop.",
  "tags": ["training", "clients"],
  "sources": [{"label": "Scoping call", "date": "2026-11-18"}]
}
```

## Waiting for a reply

A note records a change worth remembering. The summary describes the latest position.

```json
{
  "id": "ticket-transfer",
  "title": "Transfer conference ticket",
  "summary": "The organizer agreed to a transfer but has not confirmed the workshop upgrade.",
  "waiting_for": "Written confirmation from the organizer",
  "notes": [
    {"date": "2026-11-10", "text": "The original event was cancelled."},
    {"date": "2026-11-12", "text": "The user chose a transfer over a refund."}
  ],
  "sources": [{"label": "Organizer's reply", "url": "https://example.org/messages/7"}]
}
```

## A review before a deadline

The cancellation deadline is fixed. The review date leaves time to compare other options.

```json
{
  "id": "hotel-cancellation",
  "title": "Decide whether to keep the hotel reservation",
  "summary": "Free cancellation ends on February 8.",
  "review_on": "2027-02-01",
  "due_on": "2027-02-08",
  "tags": ["travel"],
  "sources": [{"label": "Booking confirmation"}]
}
```

## A decision without an immediate action

```json
{
  "id": "school-choice",
  "title": "Choose a school",
  "summary": "The family is weighing the commute against after-school options. No visit has been agreed yet.",
  "sources": [{"label": "Family conversation"}]
}
```

## A resolved matter worth keeping

An old invoice reminder may resurface. Retain the settlement so the assistant can check it first.

```json
{
  "id": "invoice-42",
  "title": "Invoice 42",
  "status": "closed",
  "summary": "The client paid invoice 42 in full.",
  "closed_reason": "The user confirmed the transfer arrived.",
  "sources": [{"label": "User confirmation", "date": "2026-11-20"}]
}
```

## When to skip a new matter

A receipt for the hotel belongs in the reservation's sources. An assistant's suggestion to visit another school is not a family decision. A newsletter the user never expressed interest in is not a commitment to read it.
