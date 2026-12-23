# Open questions

## For the team

1. **Is there a Microsoft organisation (tenant) for the newsroom, and does it have Entra ID P1?** Without P1 the free security defaults do not ask
   ordinary users for the second factor every time, and then the panel refuses an editor (ADR 0004). Until an app is registered nobody can sign in with Microsoft.
2. **Hosting details:** whose Windows server (own, rented or Azure), in which country, and which edition of SQL Server. Needed for Phase 4.
3. **For the Phase 3 plan:** in-memory data belongs to one process, so the Public API cannot see what the Admin API publishes. Now that
   SQL Server is chosen, a free local SQL Server for development is an alternative to the SQLite file proposed earlier.

## Answered by Fardin on 2026-12-23

- No reporters work inside Iran, so a provider does not have to be reachable from there.
- When approved Persian text changes, approved English and German go back to review: yes.
- Corrections need a second person: yes, any other editor or the chief editor.
- Every editor who approves Persian text has Persian as a review language: yes. The accounts must be set up that way.
- The list of 27 permissions is fine for now.

- Identity provider: Microsoft Entra ID (instead of Google, which was the first answer).
- Hosting and database: Windows and Microsoft SQL Server.
- The server ends a session by itself when nobody uses it: yes. Set to 40 minutes, so that the panel can save at 30.

## Before go-live

- **Run the domain rules and migrations against a real SQL Server** ([issue 3](https://github.com/Fardin7/Parawnews/issues/3)).
  In-memory and SQLite differ from SQL Server in text comparison, cascade paths, precision and locking.
- Connect Microsoft (README) and try two-factor sign-in with real accounts.
- Store the keys of the session cookie outside the server (ADR 0004).
- The first administrator: there is no account in an empty database, and only an administrator can invite. Phase 4 needs a one-time way in.
