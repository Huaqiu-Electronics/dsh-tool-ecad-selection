# Documentation Instructions

These instructions supplement the repository root [AGENTS.md](../AGENTS.md) for files under `docs/`.

## One home per fact

Give each fact one authoritative location and link to it elsewhere:

- `architecture.md`: current runtime composition, ownership and dependency direction.
- `development.md`: contributor setup, commands and environment-specific workflow.
- `testing.md`: test strategy and change-to-evidence selection.
- `security.md`: trust zones, sensitive data and high-risk boundaries.
- `adr/` and the root `DECISIONS.md`: decision rationale, alternatives and consequences; follow [decision records](development/decision-records.md).
- Feature references describe current behavior, operation and acceptance under their owning area. [Architecture](architecture.md) and scoped source instructions identify the owning module.
- Upgrade guides: required user actions, recovery and downgrade limits for incompatible changes; follow [the guide rules](upgrade-guides/README.md).

Do not copy complete command lists from `package.json`, restate source types, or reproduce another document's detailed explanation. Link to the owner and add only the context required by the current document.

## Document type and tense

State whether a document is a current reference, an ordered tutorial, or a decision record through its title and structure.

- Current references describe shipped behavior in the present tense.
- Tutorials use ordered steps, prerequisites and explicit verification.
- Future implementation plans belong in a proposed ADR when they represent a durable project decision.
- Historical rationale does not belong in current architecture prose.

Do not present an unimplemented plan as current behavior. When a plan ships, update the current reference and update its owning decision record to describe the implemented decision.

## Writing rules

- Repository documentation is written in English unless a document is explicitly maintained as a translation.
- Use direct technical terms and explain behavior, ownership, failure modes and safe use.
- Do not narrate the author's reasoning process or preserve review history in current reference docs.
- Use a language identifier on every fenced code block; use `plaintext` when no better language applies.
- Keep links relative inside the repository.
- Update paths, commands and contracts in the same change as the code they describe.

## Validation

Verify local links and command names after changing agent instructions, governance documents, ADRs, or project Skills. Format only changed documentation paths with the repository's Prettier configuration.
