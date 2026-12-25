# Open questions

Order from here (Fardin, 2026-12-25): run it locally (done, [LOCAL-SETUP.md](LOCAL-SETUP.md)), then hosting at IONOS, then the questions about sign-in and encryption as the
last step.

## For the team

1. **Elena: is the [threat model](THREAT-MODEL.md) accepted**, with the risks marked "left over"? In particular: should reporters need two-factor sign-in too, and may names of
   authors with a hidden byline stay readable in the database?
2. **Which IONOS server?** IONOS is chosen. It has to be a Windows VPS or server with administrator access, because SQL Server, IIS and the Windows Task Scheduler are needed;
   simple web hosting is not enough. Ask IONOS whether the data centre is in Germany and whether BitLocker can be used.
3. **Who keeps the encryption key and the backup key, and who is the second person?** A lost key means lost sources.
4. **Is SQL Server 2025 Express the right edition?** It is installed on Fardin's PC at Fardin's request, and assumed for the server too, because it is free and large enough.
5. **The Microsoft organisation (tenant).** There is none yet; a free one is wanted, for two or three reporters. Nobody can sign in on a real server without it.
   The free security defaults do not ask everybody for the second factor every time (ADR 0004).
6. **Who looks at the logs and the backup every week?** Nothing sends an alarm.
7. **How often is the public site rebuilt?** Five minutes is the proposal. A corrected or unpublished story stays public until the next build, plus up to 60 seconds.

Postponed by Fardin (2026-12-23): how the public site shows subcategories and content types.

## Answered by Fardin on 2026-12-23

- No reporters work inside Iran, so a provider does not have to be reachable from there.
- When approved Persian text changes, approved English and German go back to review: yes.
- Corrections need a second person: yes, any other editor or the chief editor.
- Every editor who approves Persian text has Persian as a review language: yes. The accounts must be set up that way.
- The list of 27 permissions is fine for now.

- Identity provider: Microsoft Entra ID (instead of Google, which was the first answer).
- Hosting and database: Windows and Microsoft SQL Server.
- The public site is built from the Public API, not read by the browser (Phase 3 plan). A correction shows only in the languages it changed.
- The server ends a session by itself when nobody uses it: yes. Set to 40 minutes, so that the panel can save at 30.

- Hosting: probably a German company, not Azure. Microsoft is only for the sign-in.
- Encryption of confidential sources and staff addresses is built now, not only planned.

## Before go-live

The security list is in the [threat model](THREAT-MODEL.md#7-before-go-live). Also:

- Run the [SQL Server tests](../README.md#tests-on-sql-server) once on the server that will be used, before it holds real data ([issue 3](https://github.com/Fardin7/Parawnews/issues/3)).
- Connect Microsoft (README) and try two-factor sign-in with real accounts.
- A timer that runs `npm run build:live` and an alarm when it fails (the old pages stay online then).
- The pages still ask search engines not to list them (`noindex`), and About, privacy and imprint texts are placeholders.
