# ADR 0008: Logs, health, session keys and backups without paid tools

Status: accepted (approved by Fardin as the Phase 4 plan, 2026-12-23)

## Decision
1. **Logs say that something happened, not to whom.** Route pattern, status, account id and a request number that the answer also carries (`X-Request-Id`). Never the message of an
   exception: SQL Server repeats the refused data in it. We log the kind of error, its number and the place in the code, and switch off Entity Framework's own log.
2. **Two health addresses.** `/health`: the process runs. `/health/ready`: it reaches the database. One word, no details.
3. **The keys of the session cookie** live in a folder, encrypted with a certificate. Without this setting the API does not start in production: ASP.NET Core would otherwise
   choose a place itself, and everybody would be signed out after an update.
4. **A small maintenance tool** (`ParawNews.Maintenance`) does what needs access to the server: first administrator, key replacement, encrypted backup. There is no web address for any of it.

## Alternatives
- **Azure Monitor, Seq and similar:** search and alerts, but paid or one more server, and logs would leave our own system. Standard output works with all of them later.
- **An endpoint for the first administrator:** easier, but a door that must never stay open.

## Consequences
- **Nobody is alerted.** Somebody has to look at the logs and the backup task every week until there is a tool.
- An error is found by its request number, not by its message. That costs some time in return for logs that anybody may read.
