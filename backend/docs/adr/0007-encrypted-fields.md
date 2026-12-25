# ADR 0007: Confidential sources and staff addresses are encrypted by the Admin API

Status: accepted (Fardin, 2026-12-23: "Approve, build encryption now")

## Context
The Express edition cannot encrypt a database, and disk encryption does not help when somebody copies the database of a running server or a backup.

## Decision
1. **AES-256-GCM in our own code** (`Core/Security/SecretBox.cs`), with the cryptography of .NET. Every value carries the id of its key and is bound to its story or person, so
   a copied value does not open elsewhere.
2. **Encrypted:** everything a confidential source says (also in versions and waiting corrections) and staff addresses. An address is found by a keyed fingerprint, which also keeps it unique.
3. **Reading is a step of its own.** Normal answers only say that there is a confidential source. `showConfidentialSources` checks the right, writes `source.view` to the audit log and
   then opens it. The panel has a button for it. A save that did not open a source sends only its id and keeps what is stored.
4. **Keys are settings**, several at once, one of them current. `renew-encryption` rewrites everything with the current key.

## Alternatives
- **Always Encrypted (SQL Server):** part of Express and protects against the database administrator too. But it ties us to SQL Server, was not testable on SQLite, and old
  versions are stored as one text, which it could only encrypt as a whole.
- **A key service (Azure Key Vault):** the best place for a key, but a paid cloud service, and hosting will not be in Azure.

## Consequences
- **A lost key means lost sources.** `database/README.md` says who keeps it and how.
- Somebody who controls the running Admin API can read everything: it has the key.
- Confidential sources cannot be searched.
- Staff names and the author behind a hidden byline stay readable in the database. This is a named risk in the [threat model](../THREAT-MODEL.md).
