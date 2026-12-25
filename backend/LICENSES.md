# Third-party packages

Versions are fixed in `Directory.Packages.props`. No paid licence, no telemetry service.

| Package | Version | Licence | Used in |
|---|---|---|---|
| .NET / ASP.NET Core | 10.0 (LTS) | MIT | everything |
| Microsoft.EntityFrameworkCore (+ Relational, InMemory) | 10.0.16 | MIT | Data |
| Microsoft.Extensions.DependencyInjection.Abstractions | 10.0.16 | MIT | Core |
| HtmlSanitizer (with AngleSharp 1.11.3 and AngleSharp.Css 1.6.1, MIT) | 11.0.103 | MIT | Admin API |
| Microsoft.AspNetCore.Authentication.OpenIdConnect (with Microsoft.IdentityModel, MIT) | 10.0.16 | MIT | Admin API |
| Microsoft.Bcl.Cryptography | 10.0.16 | MIT | Admin API; only to replace a vulnerable version |
| Microsoft.EntityFrameworkCore.Sqlite (with SQLite, public domain, and SQLitePCLRaw, Apache-2.0) | 10.0.16 | MIT | local development and tests |
| Microsoft.EntityFrameworkCore.SqlServer (with Microsoft.Data.SqlClient, MIT) | 10.0.16 | MIT | Data |
| Microsoft.EntityFrameworkCore.Design | 10.0.16 | MIT | only to write migrations; not shipped |
| Microsoft.AspNetCore.Mvc.Testing | 10.0.16 | MIT | tests only |
| Microsoft.NET.Test.Sdk | 17.14.1 | MIT | tests only |
| xunit, xunit.runner.visualstudio | 2.9.3, 3.1.4 | Apache-2.0 | tests only |
| YamlDotNet | 18.1.2 | MIT | tests only |

SQL Server 2025 Express is a program of its own on the server: free of charge, also in production, under Microsoft's own licence (not open source).

Avoided on purpose because newer versions need a commercial licence: FluentAssertions 8+, AutoMapper, MediatR.

The build fails on a package with a known vulnerability (NuGet audit, warnings are errors).
Check by hand with `dotnet list package --vulnerable --include-transitive`.
