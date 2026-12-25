# ParawNews on your own Windows PC

Both APIs, the panel and the public site on one PC, with a real Microsoft SQL Server. First run on 2026-12-25 with SQL Server 2025 Express 17.0.1000.7,
.NET SDK 10.0.405, Node 26.15.1 and Python 3.15.2.

- Everything answers only on this PC.
- **The sign-in checks no password.** This setup must never go on a server like this.

## Once

**1. Install** (PowerShell; Windows may ask for an administrator). Node 22 or newer and Python must be there too. Open a new window afterwards, otherwise
`dotnet` is not found.

```powershell
winget install --id Microsoft.DotNet.SDK.10 --exact
winget install --id Microsoft.SQLServer.2025.Express --exact
```

**2. Create the database** `ParawNews` and run both scripts as in [database/README.md](../database/README.md#first-time), with the server name
`localhost\SQLEXPRESS`. With plain `localhost` the connection fails with "error: 40". Leave out the part about accounts: here your own Windows account is used.

`sqlcmd` is not included in SQL Server Express. `winget install --id Microsoft.Sqlcmd --exact` adds it. Without it, this does the same and is what was used
in the first run (from the project folder):

```powershell
$server = 'Server=localhost\SQLEXPRESS;Integrated Security=true;TrustServerCertificate=true'
$c = New-Object System.Data.SqlClient.SqlConnection $server
$c.Open()
function Invoke-Sql($sql) { $q = $c.CreateCommand(); $q.CommandTimeout = 120; $q.CommandText = $sql; [void]$q.ExecuteNonQuery() }
Invoke-Sql 'CREATE DATABASE ParawNews'
Invoke-Sql 'ALTER DATABASE ParawNews SET READ_COMMITTED_SNAPSHOT ON'
$c.ChangeDatabase('ParawNews')
foreach ($file in '01-tables.sql', '02-accounts.sql') {
  $text = [IO.File]::ReadAllText("$PWD\backend\database\$file", [Text.Encoding]::UTF8)
  foreach ($part in [regex]::Split($text, '(?im)^\s*GO\s*$')) { if ($part.Trim()) { Invoke-Sql $part } }
}
$c.Close()
```

**3. Settings**, before the first start of the Admin API, from the project folder. They are stored in your Windows account, not in the project.

```powershell
$admin = 'backend/src/ParawNews.Admin.Api'
$public = 'backend/src/ParawNews.Public.Api'
$database = 'Server=localhost\SQLEXPRESS;Database=ParawNews;Integrated Security=true;TrustServerCertificate=true'
dotnet user-secrets set 'ConnectionStrings:ParawNews' $database --project $admin
dotnet user-secrets set 'ConnectionStrings:ParawNews' $database --project $public

# A new random key, only for the Admin API. It is not shown.
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
dotnet user-secrets set 'Encryption:Keys:local' ([Convert]::ToBase64String($bytes)) --project $admin | Out-Null
dotnet user-secrets set 'Encryption:CurrentKey' 'local' --project $admin
```

Do this only once: a second key under the same name makes the confidential sources and staff addresses in this database unreadable. The key exists only in this
Windows account. That is enough for test data. `dotnet user-secrets list` shows it, so never copy that output anywhere.

## Every time

SQL Server starts with Windows. The rest needs four PowerShell windows, each opened in the project folder. Start the Admin API first: it fills an empty database
with the sample newsroom.

```powershell
# Window 1: Admin API, http://localhost:5080/health/ready
cd backend
dotnet run --project src/ParawNews.Admin.Api
```

```powershell
# Window 2: Public API, http://localhost:5090/health/ready
cd backend
dotnet run --project src/ParawNews.Public.Api
```

```powershell
# Window 3: panel, http://localhost:8081
cd admin
npm run build:api
npm run serve:api
```

```powershell
# Window 4: public site, http://localhost:8082
cd parawnews
npm run build:live
python -m http.server 8082 --bind 127.0.0.1 -d dist-live
```

- Each API writes "Stories are stored in SQL Server." when it starts. If it says NOT CONNECTED TO SQL SERVER, stop it and repeat step 3 of "Once" in a normal
  PowerShell window; an existing database needs its OLD key, so never make a new one for it.
- Do not use the launch profile `shared`: it is for the SQLite file, not for SQL Server.
- Open the panel as `localhost`, not `127.0.0.1`, otherwise the sign-in does not work.
- If PowerShell refuses to run `npm`, write `npm.cmd` instead.
- Ctrl+C in a window stops that program. The stories stay in SQL Server.

## Test news

1. Sign in to the panel as `neda@paranews.example` with any password. Write a story in Persian with a headline, three key points, text, a category, a location and
   a source. Put (آزمایشی) in the headline, so that everybody sees it is a test. Submit it for review.
2. Sign out, sign in as `lena@paranews.example`, approve the story and publish it. Neda cannot approve her own story.
3. Run `npm run build:live` in `parawnews` again and reload the site. A story that was already read can stay in its old form for up to 60 seconds.

The sample stories of the demo newsroom are on the site too, next to your test stories.

## Before this goes to IONOS

- The local database stays on this PC. The server starts with an empty database and its own encryption key.
- A release build has no sign-in without a password. Until the Microsoft sign-in is connected, the server can show the public site, but nobody can use the panel there.
- What else is missing: [threat model](THREAT-MODEL.md#7-before-go-live) and [open questions](OPEN-QUESTIONS.md).
