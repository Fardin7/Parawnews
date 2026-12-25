# ADR 0006: SQL Server, migrations by hand, one database account for each API

Status: accepted (approved by Fardin as the Phase 4 plan, 2026-12-23). Edition assumed: SQL Server 2025 Express.

## Decision
1. **The connection string decides.** `ConnectionStrings:ParawNews` means SQL Server. Outside development it is required; nobody should write stories into memory by mistake.
   Development still works without any installation (memory or one SQLite file).
2. **The APIs never change tables.** Migrations become one SQL script that can run again. A person reads it and runs it after a backup. An API that
   finds an older database does not start.
3. **Three accounts.** The Admin API cannot change an audit entry or an old version. The Public API can read single public columns only. Only the migration account changes tables.
4. **The same tests run on SQL Server.** `ParawNews.SqlServer.Tests` contains every rule test again, plus migrations, accounts, encryption and backup. Without a server they are
   reported as skipped, not as passed.
5. **Moments in the audit log always increase.** SQL Server sorts our time-ordered ids differently, so two entries of the same moment came back in the wrong order.

## Alternatives
- **Migrate at the start of the API:** one step less, but the API would need the right to drop tables, and nobody would read the script first.
- **PostgreSQL:** free without limits and with backups of any size. The team chose SQL Server; changing means a new set of migrations and `DataServiceCollectionExtensions`.

## Consequences
- An update with a migration means a few minutes without the panel. The public site stays online, because its pages are files.
- 50 GB per database is far more than text needs. Pictures must not go into the database.
