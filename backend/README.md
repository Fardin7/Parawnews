# ParawNews back end

C# / .NET 10 (LTS). Two small web APIs on one shared core. Phases 1 to 3 of 4 are built: the core with every rule, the
Admin API with all operations the newsroom panel needs, and the Public API from which the public site is built.

```
src/ParawNews.Core        entities, every business rule, services, interfaces. No web and no database code.
  Rules/                  pure checks (who may do what, when); the C# twin of admin/src/js/domain
  Services/               load, check, change, version, audit, save. Always take the acting person first.
src/ParawNews.Data        EF Core mapping, repositories, seed. The only place that names a database engine.
src/ParawNews.Admin.Api   authenticated writes for the newsroom panel (closed by default)
  Endpoints/              one line per operation of contracts/openapi.yaml: address, permission, service call
  Contract/               the bodies and answers of the contract, and the mapping to the core
  Security/               session, sign-in at a provider, policies, limits, headers, sanitiser
  Development/            sign-in without a password and sample stories; not compiled into a release build
src/ParawNews.Public.Api  read-only, published content only; cannot even resolve a service that writes. Five GET addresses
tests/ParawNews.Core.Tests  every rule, without any web layer
tests/ParawNews.Data.Tests  the mapping on SQLite, and both hosts
tests/ParawNews.Admin.Api.Tests  the running API: every call is also compared with contracts/openapi.yaml
tests/ParawNews.Public.Api.Tests  what readers can and cannot see; also compared with the contract
tools/export-js-rules.mjs   writes what the panel's own rules answer to tests/fixtures/js-rules.json
tools/export-sample-data.mjs  writes the panel's demo newsroom to Development/sample-data.json
```

## Run

Needs the .NET 10 SDK (Windows: `winget install Microsoft.DotNet.SDK.10`).

```powershell
cd backend
dotnet test                                        # 203 tests
dotnet run --project src/ParawNews.Admin.Api       # http://localhost:5080/health
dotnet run --project src/ParawNews.Public.Api      # http://localhost:5090/health
```

The panel with the real API, in two more windows (needs Node 22 or newer and Python):

```powershell
cd admin
npm run build:api                                  # writes admin/dist-api, connected to http://localhost:5080
npm run serve:api                                  # http://localhost:8081
```

Sign in with a sample address and any password: `neda@`, `arash@`, `kian@` (reporters), `lena@`, `jonas@` (editors), `maria@` (chief editor)
or `admin@paranews.example`. Open the panel as `localhost`, not `127.0.0.1`: the session cookie belongs to one site.

**The whole way, from the panel to the public site**, in separate windows. Both APIs then share one SQLite file, `backend/.data/parawnews.db`:

```powershell
cd backend
dotnet run --project src/ParawNews.Admin.Api --launch-profile shared     # first: it creates the file
dotnet run --project src/ParawNews.Public.Api --launch-profile shared    # second window
# third window: the panel, as above. Publish something, then in a fourth window:
cd parawnews
npm run build:live                                 # writes parawnews/dist-live
python -m http.server 8082 -d dist-live            # http://localhost:8082
```

Run `npm run build:live` again after every change. A story that was already read is kept for up to 60 seconds, so an unpublished story can
survive one more build. To start again from the sample data, stop both APIs and delete `backend/.data`; do that too after an update that
changes the data model.

- Without the `shared` profile data is in memory: each API has its own copy and loses it when it stops. The seed runs at every start and never
  overwrites a list that already has entries. Sample accounts and stories are only loaded with the development sign-in.
- After a change in `admin/src/js/config/permissions.js` or `admin/src/js/domain/`, run
  `node backend/tools/export-js-rules.mjs` from the repository root and then `dotnet test`: any difference between panel and server fails.

## Configuration and secrets

Settings come from `appsettings.json`, environment variables (`Authentication__Provider`) and, in development, user secrets
(`dotnet user-secrets set "Key" "value"`, inside the API's folder). Never put a secret in `appsettings*.json`: the repository is public.

| Setting | Default | Meaning |
|---|---|---|
| `Authentication:Provider` | `None` | `None`: nobody can sign in. `Microsoft`: Microsoft Entra ID. `Development`: sample accounts, see below |
| `Authentication:PanelUrl` | | Address of the panel; the browser returns there after the sign-in |
| `Authentication:Microsoft:TenantId` | | Id of the newsroom's own Microsoft organisation. `common` and private accounts are refused |
| `Authentication:Microsoft:ClientId`, `ClientSecret` | | From the app registration. The secret only through user secrets or the environment |
| `Cors:Origins` | none | Exact addresses of the panel (Admin API; the Public API allows no other site) |
| `Database:File` | none | SQLite file for both APIs. Only in the environment `Development`: it is not encrypted |
| `Cache:Seconds` | 60 | Public API: how long an answer is kept, and so how long a story stays readable after it was unpublished. 0 = off |
| `RateLimits:RequestsPerMinute` | 1200 | Public API, per network address |
| `RateLimits:WritesPerMinute`, `SignInsPerMinute` | 120, 10 | Per person; per network address |
| `Proxy:Addresses` | none | Reverse proxies whose `X-Forwarded-*` headers count |

**Development sign-in.** It checks no password, so four things must all be true: a Debug build, `Provider` = `Development`,
the environment `Development`, and an address on this computer only. Otherwise the API does not start; a release build does not even contain it.

**Connect Microsoft.** In the [Microsoft Entra admin center](https://entra.microsoft.com), with an organisation (tenant) for the newsroom:

1. *App registrations > New registration*: "Accounts in this organizational directory only", platform *Web*, redirect address
   `https://<address of the Admin API>/auth/callback`. Then create a client secret and note when it expires.
2. *Manage > Manifest*: add the two claims that the API needs, and save.
   ```json
   "optionalClaims": { "idToken": [ { "name": "amr" }, { "name": "email" }, { "name": "xms_edov" } ] }
   ```
   `amr` says whether two factors were used, `xms_edov` whether the owner of the domain confirmed the address. **If one is missing, people are refused.**
3. Give the API `Authentication__Provider=Microsoft`, `Authentication__PanelUrl`, `Authentication__Microsoft__TenantId`,
   `Authentication__Microsoft__ClientId` and `Authentication__Microsoft__ClientSecret` through the environment.
4. Every person needs an account in that organisation, or is invited there as a guest, with the same address as in the panel.
5. Switch on two-factor sign-in. Editors, the chief editor and administrators of the panel cannot sign in without it:
   - **Security defaults (free).** Everybody must register a second factor, but Microsoft decides when to ask ordinary users for it. When it did not ask,
     the panel refuses an editor with "two-factor sign-in needed".
     [Microsoft's description](https://learn.microsoft.com/en-us/entra/fundamentals/security-defaults)
   - **Conditional Access (Entra ID P1, paid).** A rule "always require multifactor authentication" for this app. Reliable.
6. Try it with one reporter and two editors before go-live.

## Rules for changes

- A business rule goes into `Core/Rules`, with a test. Endpoints and `ParawNews.Data` contain none.
- Check permission codes with `actor.Can(...)`, never role names.
- Refuse with a `Violation` whose code is in `contracts/openapi.yaml`.
- A new endpoint: first `contracts/openapi.yaml`, then `Endpoints/`, then `npm run client` in `admin/`. Give it `.Needs(...)` or
  `.ForEveryoneSignedIn()`; without one of them it is closed for everybody, and a test compares it with `x-permission`.
- What the public may see is decided only in `Core/Rules/PublicationRules.cs` and read only in `Data/Repositories/PublishedContent.cs`. A new public
  field goes into the records of `Core/Publishing` and gets a marked secret beside it in `VisibilityTests`.
- Every write goes through a service, so that it is versioned and audited. Never put an email address or a confidential
  source into an audit text or a log.

More: [decisions](docs/adr), [open questions](docs/OPEN-QUESTIONS.md), [changelog](CHANGELOG.md), [licences](LICENSES.md).
