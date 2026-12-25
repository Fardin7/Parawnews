# ADR 0004: Microsoft Entra ID through standard OpenID Connect, our own accounts, a cookie session

Status: accepted (2026-12-23). Provider: **Microsoft Entra ID** (Fardin, 2026-12-23; Google was chosen first and
replaced the same day). Not connected yet: it needs an app registration.

## Decision
- **The provider only says who somebody is.** The core receives a verified address, the person's permanent id at the provider and whether
  two factors were used (`ExternalIdentity`). Whether this person may come in, and what they may do, is decided by our own accounts.
- **Standard OpenID Connect** (code flow with PKCE), one organisation only. Everything special about Microsoft is in
  `Security/ExternalSignIn.cs`; another provider means changing that file, not the core.
- **Invite-only.** An address must have been registered by an administrator. At the first sign-in the account is tied to the
  person's id at the provider; from then on the address alone opens nothing, so a reassigned address does not inherit an account.
  Unverified addresses are refused. All refusals look the same, except "two-factor sign-in needed".
- **Two factors are a setting of the role**, checked at the sign-in and again on every request. A person who is promoted to editor
  during a session without two factors has to sign in again.
- **The session is an encrypted cookie**: HttpOnly, Secure, SameSite=Strict. It ends after 40 minutes without a request and in any case after eight hours. The panel
  signs out after 30 minutes without input; the server waits longer so that the panel can still save open work. The panel reports activity at
  least every five minutes, so writing without saving does not end a session. The cookie holds the account id and nothing
  about rights. Every change also needs an anti-CSRF token in a header.
- **The development sign-in has four locks:** not compiled into a release build; the setting; the environment; an address on this
  computer only. If one of them does not fit, the API does not start or answers "not connected".

## Alternatives
- **Own passwords** (ASP.NET Core Identity): no dependency on a provider, but then we store passwords and build reset, lock-out and two-factor
  sign-in ourselves.
- **Tokens in the browser:** a script that gets into the page could read them. The cookie cannot be read.

## Consequences
- Panel and API must be on the same site in production, for example `admin.paranews.com` and `admin-api.paranews.com`. Otherwise the browser does
  not send the cookie.
- **Microsoft does not promise that the `email` claim is right.** With accounts of any organisation, a stranger could write an invited person's address into
  their own account. So only the newsroom's organisation is accepted, the address must be confirmed (`xms_edov`), it only finds the invitation at the
  first sign-in, and from then on the permanent id (`oid`) counts.
- **Two factors are read from `amr`.** It is an optional claim, and a missing one counts as "no second factor": somebody may be refused wrongly, but
  never let in wrongly. With the free security defaults Microsoft does not ask ordinary users every time; only Conditional Access
  (paid) guarantees it. **To be tried with real accounts before go-live.**
- The client secret expires and must be renewed in time, otherwise nobody can sign in.
- Signing out of the panel does not sign out of Microsoft. On shared computers Microsoft always asks which account to use, and people should also
  sign out of Microsoft there.
- The keys that encrypt the cookie are stored encrypted in a folder of their own (ADR 0008). A second server would need the same folder and certificate.
