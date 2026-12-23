# ADR 0002: EF Core, code first, in memory for now

Status: accepted (2026-12-23)

## Decision
- EF Core 10 behind small repositories. The engine is named only in `AddParawNewsDatabase`. Later: `UseSqlServer` and
  migrations.
- Texts in three languages are **owned types** (three columns), not JSON: they can be required, limited and searched.
- Categories, types and locations are linked by their permanent id; stories never copy a name or a coordinate.
- `Revision` is the concurrency token and the `If-Match` value of the contract.
- A version is an immutable JSON snapshot. The `DbContext` refuses to change versions and to change or delete audit entries.
- The same mapping is tested on in-memory SQLite, because the EF in-memory provider ignores foreign keys and uniqueness.

## Alternatives
- **Complex types** (the EF 10 advice for value objects) failed with the in-memory provider in a trial. Worth another look
  when it is gone.
- **Dapper:** faster reads and full SQL control, but no provider to start without a database, and mapping by hand.

## Consequences
- A real SQL Server run is still required before go-live (see OPEN-QUESTIONS).
- The story list searches text in memory after filtering in the database. Fine for thousands of stories; replace it with
  full-text search when the database is chosen.
