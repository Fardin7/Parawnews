# Open questions and known differences

## Questions for the team

1. **Hedi:** which identity provider for "Sign in with Google", and do reporters inside Iran reach it? (blocks real sign-in)
2. **Hedi:** hosting and database engine, and where the servers may stand.
3. **Maria:** when approved Persian text changes, should approved English and German also go back to review? Today: no,
   as in the panel.
4. **Maria:** `correction.approve` exists but nothing uses it. Should corrections need a second person?
5. **Maria:** is every editor who approves Persian text registered with Persian as a review language? Anyone without it can
   no longer approve.
6. **Priya:** confirm the final permission list (27 codes).
7. **For the Phase 3 plan:** in-memory data belongs to one process, so the Public API cannot see what the Admin API
   publishes. Proposal: a local SQLite file for development.

## Panel and mock, to fix in Phase 2

- The panel calls `listPeople` at start-up, but the contract and its HTTP adapter do not have it.
- The mock lets anyone with the approve permission approve Persian text.
- The mock writes the invited person's email address into the audit log, which editors can read.
- The mock's restore on a published story keeps a language approved although its text changed.
- The mock accepts `mailto:` source links; the contract says http(s).

## Before go-live

- **Run the domain rules and migrations against a real SQL Server before go-live.** Tracked as a GitHub issue.
  In-memory and SQLite differ from SQL Server in text comparison, cascade paths, precision and locking.
