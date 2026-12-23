# ParawNews back end

C# / .NET 10 (LTS). Two small web APIs on one shared core. Phase 1 of 4 is built: the core, the data model, the seed data
and the tests. There are no content endpoints and no sign-in yet, so both APIs only answer `/health`.

```
src/ParawNews.Core        entities, every business rule, services, interfaces. No web and no database code.
  Rules/                  pure checks (who may do what, when); the C# twin of admin/src/js/domain
  Services/               load, check, change, version, audit, save. Always take the acting person first.
src/ParawNews.Data        EF Core mapping, repositories, seed. The only place that names a database engine.
src/ParawNews.Admin.Api   authenticated writes for the newsroom panel (closed by default)
src/ParawNews.Public.Api  read-only, published content only; cannot even resolve a service that writes
tests/ParawNews.Core.Tests  every rule, without any web layer
tests/ParawNews.Data.Tests  the mapping on SQLite, and both hosts
tools/export-js-rules.mjs   writes what the panel's own rules answer to tests/fixtures/js-rules.json
```

## Run

Needs the .NET 10 SDK (Windows: `winget install Microsoft.DotNet.SDK.10`).

```powershell
cd backend
dotnet test                                        # 99 tests
dotnet run --project src/ParawNews.Admin.Api       # http://localhost:5080/health
dotnet run --project src/ParawNews.Public.Api      # http://localhost:5090/health
```

- Data is in memory: each API has its own copy and loses it when it stops. The seed runs at every start and never
  overwrites a list that already has entries. It creates no accounts.
- After a change in `admin/src/js/config/permissions.js` or `admin/src/js/domain/`, run
  `node backend/tools/export-js-rules.mjs` from the repository root and then `dotnet test`: any difference between panel and server fails.

## Configuration and secrets

Settings come from `appsettings.json`, environment variables and, in development, user secrets
(`dotnet user-secrets init`, then `dotnet user-secrets set "Key" "value"`, inside the API's folder). There are no secrets in Phase 1. Never put one in
`appsettings*.json`.

## Rules for changes

- A business rule goes into `Core/Rules`, with a test. Controllers and `ParawNews.Data` contain none.
- Check permission codes with `actor.Can(...)`, never role names.
- Refuse with a `Violation` whose code is in `contracts/openapi.yaml`.
- Every write goes through a service, so that it is versioned and audited. Never put an email address or a confidential
  source into an audit text or a log.

More: [decisions](docs/adr), [open questions](docs/OPEN-QUESTIONS.md), [changelog](CHANGELOG.md), [licences](LICENSES.md).
