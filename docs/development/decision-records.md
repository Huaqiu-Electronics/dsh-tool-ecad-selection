# Decision records

Use [DECISIONS.md](../../DECISIONS.md) to index consequential decisions affecting the DSH plugin or its integration boundaries. Use an architecture decision record under `docs/adr/` when the decision needs its own rationale.

A proposed record describes the problem, options, trade-offs, and acceptance criteria. An accepted record names the owner and the agreed outcome. When the change is implemented, record the evidence and update [architecture](../architecture.md) if runtime ownership changed.

For a decision that replaces an earlier one, link the records and explain what callers need to migrate. Include recovery steps when the change affects installed plugin compatibility or durable state. Routine implementation choices belong near the code they explain.
