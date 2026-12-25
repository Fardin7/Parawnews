# Database

SQL Server 2025 Express (free: 50 GB per database, no Agent, no encryption of the whole database or of backups; both are solved below).
**Nothing here has been applied to a production database.** A person does that, step by step, with a backup first.

| File | What it does | How it is made |
|---|---|---|
| `01-tables.sql` | All tables. Can run again: it skips what is there | generated, never edit it |
| `02-accounts.sql` | What each program may do | by hand; a new table is closed until it is added |

## First time

On the database server, in PowerShell as an administrator of SQL Server. `sqlcmd` needs `-I`, otherwise SQL Server refuses one of the indexes.
Use the name of your instance: SQL Server Express is usually `localhost\SQLEXPRESS` instead of `localhost`.

```powershell
cd backend\database
sqlcmd -S localhost -E -C -b -Q "CREATE DATABASE ParawNews; ALTER DATABASE ParawNews SET READ_COMMITTED_SNAPSHOT ON"
sqlcmd -S localhost -E -C -b -I -d ParawNews -i 01-tables.sql
sqlcmd -S localhost -E -C -b -I -d ParawNews -i 02-accounts.sql
```

`READ_COMMITTED_SNAPSHOT` lets people read a story while somebody else saves it. `-C` accepts the server's own certificate; that is fine on the same computer only.

**Accounts.** Best are Windows accounts without a password, for example the identities of the two IIS application pools:

```sql
USE ParawNews;
CREATE LOGIN [IIS APPPOOL\parawnews-admin-api] FROM WINDOWS;
CREATE USER admin_api FOR LOGIN [IIS APPPOOL\parawnews-admin-api];
ALTER ROLE parawnews_admin_api ADD MEMBER admin_api;
CREATE LOGIN [IIS APPPOOL\parawnews-public-api] FROM WINDOWS;
CREATE USER public_api FOR LOGIN [IIS APPPOOL\parawnews-public-api];
ALTER ROLE parawnews_public_api ADD MEMBER public_api;
```

| Account | Rights | Used for |
|---|---|---|
| Migration | `db_owner` of this database | the scripts above, `renew-encryption` |
| Admin API | role `parawnews_admin_api` | the API, `first-admin` |
| Public API | role `parawnews_public_api` | the API |
| Backup | `db_backupoperator` here, and `CREATE ANY DATABASE` on the server (SQL Server asks for it to check a backup file) | the nightly backup |

Settings: `ConnectionStrings__ParawNews=Server=localhost;Database=ParawNews;Integrated Security=true;Encrypt=true;TrustServerCertificate=true` for each API,
as an environment variable of its own process. SQL Server must not be reachable from the internet; the network protocol can stay switched off.

**First administrator**, once, with the settings of the Admin API in the same window. It asks for name and address:

```powershell
ParawNews.Maintenance.exe first-admin
```

## Change the data model

1. Change the classes and their configuration in `ParawNews.Data`.
2. Write the migration and the script (tool: `dotnet tool install --global dotnet-ef --version 10.0.16`):
   ```powershell
   cd backend\src\ParawNews.Data
   dotnet ef migrations add WhatChanges
   dotnet ef migrations script --idempotent -o ..\..\database\01-tables.sql
   ```
3. New table: add it to `02-accounts.sql`. Tests fail when model, migration and scripts do not belong together.
4. A second person reads the generated SQL. Look for `DROP` and for columns that lose data.
5. On the server: backup, stop the APIs, both scripts, start the APIs. The APIs never change tables themselves; without the newest migration they do not start.

Going back means restoring the backup.

## Encryption key

Confidential sources and staff addresses are encrypted by the Admin API ([ADR 0007](../docs/adr/0007-encrypted-fields.md)). `ParawNews.Maintenance.exe new-key` prints a key.

- Setting: `Encryption__Keys__<id>=<key>` and `Encryption__CurrentKey=<id>`, for the Admin API and the maintenance tool. **Never for the Public API.**
- **Keep a copy outside the server**, for example in the newsroom's password manager, where two people can reach it. Without it the sources are lost for good.
- **Replace it** when somebody who knew it leaves: add a second key, make it the current one, restart the API, run `renew-encryption` with the migration
  account until it says 0, then remove the old key. Old backups still need the old key, so keep that as long as the backups.

## Backup

`Backup__Key` is another key from `new-key`, kept in the same way but **never in the folder of the backups**. The folder needs write access for the SQL Server service
and must be closed to everybody else, because a readable file exists there for a moment.

```powershell
ParawNews.Maintenance.exe backup D:\Backup\ParawNews 30
```

It saves, lets SQL Server check the file, encrypts it, checks that it opens, and only then deletes backups older than 30 days. Every night with the Windows Task Scheduler:

```powershell
$action  = New-ScheduledTaskAction -Execute 'C:\ParawNews\Maintenance\ParawNews.Maintenance.exe' -Argument 'backup D:\Backup\ParawNews 30'
$trigger = New-ScheduledTaskTrigger -Daily -At 3am
Register-ScheduledTask -TaskName 'ParawNews backup' -Action $action -Trigger $trigger -User 'SERVER\parawnews-backup' -Password (Read-Host 'Password')
```

The settings belong in the environment of that account. Copy the encrypted files to a second place outside this server. A failed run
ends with an error code in the Task Scheduler, but **nobody is told**: look every week.

At most one day of work is lost. If that is too much, run it more often.

## Restore

Try this on another computer before go-live, and then twice a year.

```powershell
ParawNews.Maintenance.exe decrypt-backup D:\Backup\ParawNews\parawnews-20270101-030000.bak.enc D:\Restore\parawnews.bak
sqlcmd -S localhost -E -C -b -Q "RESTORE DATABASE ParawNews FROM DISK = 'D:\Restore\parawnews.bak' WITH REPLACE, CHECKSUM"
Remove-Item D:\Restore\parawnews.bak    # it is readable
```

1. Stop both APIs first. On another computer the paths differ: `RESTORE FILELISTONLY` shows the files, `WITH MOVE` places them.
2. On another computer, create the logins and connect them again: `ALTER USER admin_api WITH LOGIN = [...]`.
3. Start the APIs, sign in, open a story and press "Show confidential sources". If that works, the encryption key is the right one.
4. What was unpublished or corrected after the backup is back in its old state. Compare with the audit log or the team's memory before the next site build.
