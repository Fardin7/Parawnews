# Threat model of the Admin API

Status: written for v0.4.0 (2026-12-23). **Waiting for Elena's review.** Nothing here has been tested by an independent person yet.
Covers the Admin API, its database, backups and the maintenance tool. The browser side is in [admin/docs/SECURITY.md](../../admin/docs/SECURITY.md).

Every protection names the test that proves it. A protection without a test says so.

## 1. What we protect

| Asset | Worst case |
|---|---|
| **Confidential sources** (name, contact, note) | A source is identified, with danger to that person |
| **Journalist identities**: authors with a hidden byline, staff addresses | A journalist or their family is put under pressure |
| **Unpublished stories**, waiting corrections, versions | Early publication, or pressure before publication |
| **What readers see**: stories, corrections, the breaking ticker | A false story under our name |
| **Accounts, roles, permissions** | Everything above at once |
| **Audit log and versions** | Nobody can find out what happened |

## 2. Who might attack

1. Somebody outside without an account, including a state actor interested in sources.
2. Somebody with a stolen account or an open computer in the newsroom.
3. A member of staff who looks at more than their work needs.
4. Somebody with access to the server, the database or a backup file (hosting company, thief of a disk).

## 3. Where they can get in

```
browser --HTTPS--> Admin API --own account--> SQL Server <--own account-- Public API <-- site build
                      ^                          |
   Microsoft sign-in -'                          '--> encrypted backup file --> second place
   administrator on the server --> maintenance tool
```

| Entry point | Open to |
|---|---|
| `GET /auth/sign-in`, `/auth/callback`, `POST /api/v1/auth/session` and the password-reset answer (501) | everybody |
| `GET /health`, `/health/ready` | everybody; they answer one word |
| the other operations under `/api/v1` | signed-in people, by permission |
| SQL Server | the server itself only (**to be set up**, §7) |
| Maintenance tool, backup folder, settings | administrators of the server |

## 4. Top risks

### R1. Broken access control: somebody reads or does what they may not (A01)

The most likely and most harmful risk, so it has the most layers.

| Protection | Proven by |
|---|---|
| An endpoint without a rule is closed, also one that somebody adds later | `HostTests.An_admin_endpoint_without_a_rule_is_closed`, `ContractTests.Nothing_answers_without_a_sign_in` |
| Every operation asks for exactly the permission in the contract | `ContractTests.The_api_has_exactly_the_operations_of_the_contract`, `PermissionTests.Without_the_permission_every_operation_refuses` |
| The core checks again, with the story in hand (whose is it, which state) | `StoryTests.A_reporter_edits_only_drafts`, `AuditAndArchitectureTests.Somebody_without_any_permission_can_do_nothing` |
| The id of somebody else's story answers 404, like an id that does not exist | `StoryTests.A_reporter_does_not_even_learn_that_a_foreign_story_exists` |
| Rights are read again for every request: a removed right or account works at once | `PermissionTests.A_change_of_rights_works_at_once_for_a_session_that_is_open` |
| Nobody approves their own story or correction. Only the chief editor's override permission allows it for a story | `WorkflowTests.Nobody_approves_their_own_story_except_with_the_override`, `CorrectionTests.The_chief_editor_has_no_exception` |
| Managing accounts, roles and hard deletion stay in the administrator role, whatever the data says | `AccessTests.Dangerous_permissions_in_bad_data_are_never_effective` |
| Each API has its own database account. The Public API cannot read one internal column | `AccountTests.The_public_api_can_read_public_columns_and_nothing_else` |

**Left over:** an editor may read every story. That is the way the newsroom works; the log shows who opened confidential sources, not who read a draft.

### R2. A confidential source becomes known (A01, A04)

| Protection | Proven by |
|---|---|
| Stored encrypted (AES-256-GCM), also in versions and waiting corrections. A value copied to another story does not open | `EncryptionTests.A_confidential_source_is_never_stored_readable`, `ToolTests.No_table_holds_a_readable_source_or_address` |
| Only the author and people with `source.confidential.view` can open it. Administrators cannot | `EncryptionTests.Showing_needs_the_right_and_leaves_one_entry_each_time` |
| The panel shows only that there is one. Opening it writes an audit entry first; without the entry nothing is shown | the same, and `PermissionTests.Confidential_sources_and_addresses_reach_only_those_who_may_see_them` |
| Making a source public never uncovers what was stored | `EncryptionTests.An_unopened_source_is_kept_and_never_uncovered_by_a_save` |
| The Public API has no key and no right to the encrypted column | `AccountTests.The_public_api_can_read_public_columns_and_nothing_else` |

**Left over:** who controls the running Admin API has the key and can read everything. An editor can copy what they see. A name written into the story text or a
review comment is not encrypted: the newsroom must not do that.

### R3. A journalist is identified

| Protection | Proven by |
|---|---|
| A hidden byline never leaves the Public API | `VisibilityTests.No_internal_field_leaves_the_api` |
| Staff addresses are encrypted; the sign-in finds them by a keyed fingerprint | `EncryptionTests.An_address_is_stored_sealed_and_found_after_the_key_is_replaced` |
| Addresses reach only people who manage accounts | `PermissionTests.Confidential_sources_and_addresses_reach_only_those_who_may_see_them` |

**Left over, on purpose:** staff names and the author of a story with a hidden byline are **readable in the database**. Every list needs them, and the database account
of the Public API can read them too. Who takes the database learns who wrote what. Encrypting them would protect only against that case; decide before
the first story where this is dangerous. A pseudonym as display name helps at once.

### R4. A stolen account or session (A07)

| Protection | Proven by |
|---|---|
| No passwords here. Only invited accounts, one Microsoft organisation, tied to the person's permanent id | `SignInTests.A_linked_account_cannot_be_taken_over_with_its_address`, `SecurityTests.Only_one_organisation_can_be_connected` |
| Editors, chief editor and administrators need two factors, checked at every request | `SignInTests.Roles_that_need_two_factor_need_it_at_sign_in_and_on_every_request` |
| The session ends after 40 minutes without use and after 8 hours; scripts and other sites cannot use the cookie | `SecurityTests.A_session_ends_when_nobody_uses_it_and_after_a_working_day`, `SecurityTests.The_cookie_is_closed_to_scripts_and_other_sites_and_answers_are_never_cached` |
| The keys behind the cookie are encrypted with a certificate | `OperationTests.Session_keys_are_stored_encrypted_and_survive_a_restart` |
| Sign-in attempts and changes are limited | `SecurityTests.Too_many_changes_or_sign_ins_are_slowed_down_and_reading_is_not` |

**Left over:** two factors were never tried with real Microsoft accounts. **Reporters need only one factor**, and they write confidential sources. We recommend two factors for
everybody; it is one setting of the role. A copied cookie works until the session ends or the account is deactivated.

### R5. Harmful text runs in the panel or on the site (A05)

| Protection | Proven by |
|---|---|
| Text is cleaned on the server with the same list as in the panel | `StoryTests.Unsafe_text_is_cleaned` |
| All database access goes through EF Core with parameters | no test; checked by reading: the only hand-written SQL is the backup command, with a parameter |
| Links of sources are web addresses only | `StoryTests.Source_links_are_web_addresses` |

### R6. A false or silently changed story (A08)

| Protection | Proven by |
|---|---|
| A published story changes only through a correction that a second person approves, with a public note | `CorrectionTests.Live_text_and_details_are_never_saved_directly`, `CorrectionTests.Readers_see_a_correction_only_after_a_second_person_approved_it` |
| Breaking news needs the chief editor | `StoryTests.Breaking_news_needs_the_chief_editor` |
| Neither API can change an audit entry or an old version. The database refuses it, not only the program | `AccountTests.The_admin_api_cannot_rewrite_history_or_change_tables` |

**Left over:** a hard delete (administrators, with a reason) removes the versions of a story; the audit entry stays. An administrator of SQL Server can change everything, also the audit log.

### R7. The database or a backup is stolen, or lost (A04)

| Protection | Proven by |
|---|---|
| Backups are checked and encrypted with a key of their own | `ToolTests.A_backup_is_encrypted_and_can_be_restored`, `ToolTests.A_damaged_backup_file_does_not_open` |
| A key can be replaced without losing data | `ToolTests.After_renewal_the_old_key_is_not_needed_any_more` |
| The disk is encrypted (BitLocker) | to be set up, §7 |

**Left over:** **if the encryption key is lost, confidential sources and staff addresses are lost.** Two people must be able to reach it. During a backup a readable
file exists for a few seconds, so only administrators may open that folder.

### R8. Logs tell too much, or too little (A09)

| Protection | Proven by |
|---|---|
| Logs hold no name, address, source, story text, search word or network address | `OperationTests.Refusals_are_logged_with_a_number_and_without_personal_data` |
| An error of SQL Server is logged by number, because its text repeats the data | `AccountTests.An_unexpected_database_error_is_logged_without_the_text_of_the_story` |
| Refused requests and sign-ins are logged with a number that the answer also carries | the same |

**Left over: nobody is alerted.** Somebody must look at the log, and at `source.view` in the audit log, once a week.

### R9. Wrong settings (A02) and errors (A10)

| Protection | Proven by |
|---|---|
| Without database, encryption key, session keys or certificate the API does not start | `OperationTests.A_missing_setting_stops_the_start_in_production` |
| The development sign-in cannot run in production | `SecurityTests.The_development_sign_in_does_not_start_in_production` |
| It does not start on a database without the newest migration | `MigrationTests.An_api_does_not_start_on_an_old_database_and_does_not_change_it` |
| An unexpected error answers 500 with a number and no details; a refused action changes nothing | `AccountTests.An_unexpected_database_error_is_logged_without_the_text_of_the_story`, `AuditAndArchitectureTests.A_refused_action_leaves_no_trace_in_the_data` |

## 5. OWASP Top 10:2025

| Category | Risks above | State |
|---|---|---|
| A01:2025 Broken Access Control | R1, R2 | built and tested; needs an independent test |
| A02:2025 Security Misconfiguration | R9 | API built; the server is not set up yet |
| A03:2025 Software Supply Chain Failures | | few packages with fixed versions, and the build fails on a known vulnerability. No automatic build server yet |
| A04:2025 Cryptographic Failures | R2, R7 | built and tested; keeping the keys is open |
| A05:2025 Injection | R5 | built and tested |
| A06:2025 Insecure Design | all | four-eyes rule, separate APIs and accounts, this document |
| A07:2025 Authentication Failures | R4 | built; not tried with real Microsoft accounts |
| A08:2025 Software or Data Integrity Failures | R6 | built and tested; releases are not signed |
| A09:2025 Security Logging & Alerting Failures | R8 | logging built; **no alerting** |
| A10:2025 Mishandling of Exceptional Conditions | R9 | built and tested |

## 6. Not covered

Uploads (there is no file storage yet; location data in pictures must be removed then), email, the hosting company itself, attacks that flood the server, and legal demands to
hand over data.

## 7. Before go-live

- [ ] Elena accepts this document and the risks marked "left over"
- [ ] An independent person tests access control (R1, R2) on the real server
- [ ] SQL Server accepts connections only from the server itself; the disk is encrypted; the firewall opens only HTTPS
- [ ] Three database accounts ([database/README.md](../database/README.md)); nobody uses `sa`
- [ ] The encryption key and the backup key are kept outside the server; two people can reach them
- [ ] A restore has been tried on another computer
- [ ] Two-factor sign-in tried with real accounts; decided whether reporters need it too
- [ ] Decided whether names of authors with a hidden byline may stay readable in the database
- [ ] Named: who reads the logs every week
