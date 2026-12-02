# Engineering principles

Apply these requirements when designing, implementing or reviewing code. Repository standing orders and scoped agent guides define concrete ownership and verification rules.

- Clarify business goals, domain boundaries, module responsibilities, dependency direction and data flow before coding. Design for maintenance, but defer abstractions until a second real use case; implement one scenario directly.
- Keep modules cohesive and interfaces small. Split by responsibility before a file reaches 500 lines.
- Separate protocol, domain, persistence and view models. Validate and transform data at boundaries; avoid shared mutable state across layers.
- Handle idempotency, races, transactions, timeouts, cancellation, retries, backpressure and cleanup. Preserve errors rather than masking them with unbounded retry, swallowed exceptions or implicit shared state.
- Complete frontend loading, empty, error, retry, feedback and accessibility states. Control rendering cost and concurrent requests.
- Reuse stable business semantics and existing dependencies. Explain necessary duplication and why its behavior evolves independently. Check root and workspace dependencies, documentation and types before adding a library or replacing generic functionality.
- Preserve rationale for non-obvious design, compatibility constraints, defects and temporary workarounds. Document scope, risk and removal conditions; associate debt with a trackable task. Record key architectural decisions in ADRs instead of contextless TODOs.
- Keep changes verifiable, observable and rollbackable. Match behavior to tests, retain diagnostic context without exposing secrets, and assess compatibility and recovery.
- Remove obsolete internal implementations during refactoring. Do not introduce deprecated shims, parallel writes or old-path compatibility layers. Stable external APIs and database contracts have separate compatibility obligations.
