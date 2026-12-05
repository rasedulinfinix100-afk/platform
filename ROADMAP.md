# Financial Method Controls Roadmap

Last reviewed: 2026-11-30
Project: Lotto BD (GitHub Pages + Supabase)
Scope: Deposit and Withdrawal payment-method availability controls only.

## Non-negotiable safety rules
- Do not drop, rename, or replace existing financial SQL functions.
- Preserve the existing function signatures and definitions for:
  - financial_create_deposit
  - financial_create_withdrawal
  - financial_create_bank_withdrawal
  - financial_admin_update_withdrawal_method
  - financial_review_deposit
  - financial_review_withdrawal
  - financial_get_wallet
- Any database change must be additive and isolated in a new numbered migration.
- Save the exact SQL to supabase/sql-backups before applying it.
- Verify the backup and migration contents are byte-for-byte identical before execution.
- Do not test approve/reject/paid/failed financial actions against production customer accounts.
- No deployment or production financial testing without explicit approval.

## Existing deployed state (verified 2026-11-30)
- Migration 022: financial_method_controls (database version 20261129191220).
- Migration 023: financial_method_control_guards (database version 20261129191238).
- Matching SQL backups exist:
  - supabase/sql-backups/022-financial-method-controls/022-financial-method-controls.sql
  - supabase/sql-backups/023-financial-method-control-guards/023-financial-method-control-guards.sql
  - supabase/sql-backups/024-financial-method-control-expiry/024-financial-method-control-expiry.sql
  - supabase/sql-backups/025-method-direction-support/025-method-direction-support.sql
- Migration 024 (financial_method_control_expiry) was applied successfully; backup and migration Git blob SHA are identical: 6269e995bd73d7bb3f662191c8565629569d80a6.
- Migration 025 (method_direction_support) was applied successfully; backup and migration Git blob SHA are identical: 7295087389d87d5bf02239407a2c397fc0eeba32.
- Payment methods now explicitly declare deposit_supported and withdrawal_supported. The existing Bank Transfer method is withdrawal-only and is excluded from Deposit controls.
- The corresponding migration and backup files have matching Git blob SHA values.
- Two BEFORE INSERT triggers currently enforce method controls on deposit_requests and withdrawal_requests.
- Existing financial request and wallet SQL functions remain present in the database.
- The financial Edge Function is deployed ACTIVE at version 15 (self-validates the bearer token and admin role).
- Customer deposit and withdrawal method lists now filter by control mode and expiry; scheduled methods become visible after expiry without a cron job.
- Admin method lists expose the control mode and expiry.
- Method configuration edits preserve manual/scheduled controls; withdrawal amount/fee updates continue to call the original financial_admin_update_withdrawal_method function.
- A shared admin UI control panel is integrated into Deposit Management and Withdrawal Management.

## Implementation roadmap

### Phase 1 — Compatibility and safety review
- Capture current definitions and signatures of all financial SQL functions.
- Capture trigger definitions and current payment-method rows.
- Confirm existing wallet, reservation, ledger, review and private bank-detail functions are unchanged.
- Establish regression checks before any code or schema changes.

### Phase 2 — Additive database correction
- [x] Keep existing financial SQL functions unchanged.
- [x] Use the separate admin-control RPC; tightened it so scheduled disable requires a future expiry within 365 days.
- [x] Add direction-support flags and preserve the existing Bank Transfer withdrawal-only behavior.
- [x] Scheduled expiry is effective from the stored timestamp; no cron job is required.
- [x] Manual disable remains indefinite until an explicit admin enable action.
- [x] Save and verify numbered SQL backup before applying migration 024.

### Phase 3 — Edge Function integration
- [x] Add admin-only method-control action using the authenticated admin identity.
- [x] Add expiry-aware customer method lists for deposit and withdrawal.
- [x] Filter unsupported directions from customer lists and admin controls; database triggers reject unsupported direction requests.
- [x] Expose control mode and expiry in admin method-list responses.
- [x] Preserve existing financial actions and payload contracts.
- [x] Preserve active manual/scheduled controls during configuration edits.

### Phase 4 — Admin UI integration
- [x] Add global and per-method controls to Deposit Management and Withdrawal Management.
- [x] Support Enable, Manual Disable, and Scheduled Disable.
- [x] Show control status and expiry; expired schedules display as enabled.
- [x] Require confirmation for control actions and a selected expiry for scheduled disable.
- [x] Keep deposit/withdrawal review actions and wallet logic unchanged.

### Phase 5 — Verification
- Static/type checks and review of the exact changed-file diff.
- Verify function definitions and signatures match the pre-change snapshot.
- Verify triggers are limited to the intended request tables.
- Test method listing and control behavior with isolated test methods/test accounts:
  - enabled method appears and accepts a request
  - manual-disabled method is hidden and request creation is rejected
  - scheduled-disabled method is hidden and request creation is rejected before expiry
  - scheduled method becomes visible and accepts a request after expiry
  - editing method configuration does not override a control unexpectedly
- Verify audit log entries and that withdrawal reservations/ledger behavior is unchanged.
- Do not use production financial operations as test cases.

## Current status (2026-11-30)
- Phases 1–4 implemented.
- Migrations 022, 023, 024, and 025 are applied; all four backup/migration pairs are byte-for-byte identical.
- Edge Function financial is ACTIVE version 15.
- GitHub frontend files are committed to main. No separate GitHub Pages deployment status was verified.
- Verified that the definitions and signatures of all seven protected existing financial SQL functions remain identical to the baseline hashes captured before this update:
  - financial_admin_update_withdrawal_method: 16a6bb226edf08b4782a904d4735cad6
  - financial_create_bank_withdrawal: a0b5fafbcc589e8ffd2bc3717fe1ad8b
  - financial_create_deposit: 11583f5f1b9ac312d2e55cac96e24be4
  - financial_create_withdrawal: af9be81ee5486922d361dbe9b152326b
  - financial_get_wallet: 863aa1fcd0ea6d4d7b155d5f5dbc4e9d
  - financial_review_deposit: a44581aab0d9dac8cbf9fa78553a110d
  - financial_review_withdrawal: 2683e0885024eb107fa363290f1f6a20
- Read-only SQL checks confirm current method availability values are consistent with the configured legacy flags and control modes.
- Remaining verification: run the site's TypeScript/build checks and perform authenticated admin UI testing with a dedicated test account and non-production test methods. No financial request, approval, payout, or wallet mutation was used as a test.
- Until those final checks are complete, treat this as implemented but not fully end-to-end verified.


## Security remediation follow-up (2026-11-30)

### Admin Bootstrap lifecycle
- [x] Verified the designated primary admin account exists, email is confirmed, and `app_metadata.role = admin`.
- [x] Retired the `admin-bootstrap-self` privilege path. Edge Function now returns HTTP 410 and requires gateway JWT verification; version 3.
- [x] Removed the obsolete frontend route `app/admin-bootstrap/page.tsx`.
- [x] No SQL migration was needed for endpoint retirement; this was an Edge Function lifecycle change.

### Profile REST mismatch and NID cleanup
- [x] Removed direct frontend GET/PATCH calls to `/rest/v1/profiles`.
- [x] Added authenticated `profile.get` and allowlisted `profile.email.update` actions to `account-security`.
- [x] Added server-side cleanup of the authenticated user's uploaded NID object when NID submission fails validation, is rate-limited, conflicts with an existing pending request, or the database insert fails.
- [x] Kept the NID bucket private and did not add a broad Storage DELETE policy.
- [ ] Still required: test Profile load/email update and NID failed-submit cleanup with a dedicated test account; no production NID data was deleted for testing.

### Card PIN re-authentication
- [x] Card reveal now requires the current account password to be verified through Supabase Auth before returning card number/PIN.
- [x] Existing reveal rate limit remains in place (3 attempts per 10 minutes).
- [ ] Still required: authenticated end-to-end test with a dedicated test account, including wrong password, correct password, and rate-limit behavior.

### RLS policy review (read-only)
- [x] Reviewed the 10 public tables reported by the Security Advisor as RLS-enabled with no policies.
- [x] These tables are intended for backend/service-role access; service_role bypasses RLS and frontend direct table access is not used for these financial/private records.
- [x] Did not add broad `authenticated` or `anon` policies. No policy change was justified by the reviewed access paths.
- [x] Existing owner-scoped profile and verification policies and private NID Storage policies remain unchanged.
- [x] No existing SQL function was modified, dropped, renamed, or replaced.
- [x] No new SQL DDL was required for these code-path remediations; therefore no Migration 026 or empty SQL backup was fabricated. Database migration history remains through 025.
- [ ] Leaked Password Protection intentionally deferred at the user's request.

### Deployment and verification notes
- Supabase `admin-bootstrap-self`: ACTIVE version 3, `verify_jwt=true`, handler permanently returns 410.
- Supabase `account-security`: ACTIVE version 9, manual bearer authentication retained.
- GitHub commits:
  - Bootstrap page removal: `0054405e34168cf8e8a132ec96ca69134b305a63`
  - Profile REST routing: `3a868965630b1960610d7bd250515f9cf1bbfb36`
  - Card re-auth UI: `a5fdc34173e82e8a79e3d99531e61515c8a68910`
  - Account-security source synchronized: `dfa2f266743f47a6cbf93ecc9a72ede40cbb484b`
- Static source checks confirm no direct `/rest/v1/profiles` reference remains in the Profile page and the deployed Function contains profile actions, NID cleanup, and password re-authentication.
- Runtime UI tests and GitHub Pages build/deployment have not been independently verified.


### User-reported Profile/Card regression fix (2026-11-30)
- [x] Investigated the supplied screenshots. The Profile page showed `user is not defined`; Account Info showed Customer ID and Account Status as blank.
- [x] Root cause: the recent `account-security` changes had two incorrect identifier references in account-card database lookups: `cardGet(userId)` referenced undefined `user.id`, and `cardReveal(user)` referenced undefined `userId`. The card lookup error caused the Profile page's parallel load request to fail, so the profile record was not applied to the UI.
- [x] Corrected `cardGet` to filter by its `userId` parameter and `cardReveal` to filter by authenticated `user.id`.
- [x] Deployed `account-security` version 10 and synchronized its source to GitHub.
- [x] Read-only database verification confirmed the selected account's profile row contains Customer ID and account status; the account-card existence flag was also checked without retrieving card number or PIN.
- [ ] User should reload the GitHub Pages site and confirm Profile card and Account Info values render. No card number/PIN was read or disclosed during this audit.
- No SQL was changed and no migration was required; this was an Edge Function variable-reference bug. Existing SQL functions remain untouched.
- Fix commit: `3bd9cc656b40d946a230d6a58753b4ce57b7cd15`.


## Contact email lock and Admin override (2026-11-30)

- [x] Added Migration `20261129213059_contact_email_lock_admin_update` (Migration 026).
- [x] Saved identical SQL backup at `supabase/sql-backups/20261129213059_contact_email_lock_admin_update.sql`.
- [x] Verified migration and backup are byte-for-byte identical (same Git blob SHA).
- [x] Added a database guard trigger so contact email changes must pass through the approved SECURITY DEFINER functions; existing SQL functions were not altered.
- [x] Added `profile_set_contact_email`: authenticated user flow is mediated by account-security; first write succeeds only while profile email is NULL. A second write returns false.
- [x] Added `admin_update_contact_email`: verifies the actor's `auth.users.raw_app_meta_data.role = admin`, validates reason and target, changes email, and records a masked before/after value plus reason in `admin_audit_log`.
- [x] Revoked direct function execution from PUBLIC/anon/authenticated; granted execute only to service_role.
- [x] Updated `account-security` to call the first-write RPC.
- [x] Updated `admin-user-management` with `users.update-contact-email`; Admin UI now has an Edit email action with a mandatory reason.
- [x] Profile UI masks a saved email (e.g. `ra********88@gmail.com`), disables the field, and hides Save after it is locked.
- [x] Deployed `account-security` v11 and `admin-user-management` v9.
- [x] Verified service_role can execute first-write RPC; authenticated cannot execute it directly.
- [x] Transactional assertion verified first write returns true and subsequent write returns false; test transaction rolled back.
- [x] Verified current profile email remains NULL after test rollback; no contact email has been saved for the account yet.
- [x] Rechecked protected Financial SQL function hashes: `financial_create_deposit`, `financial_review_deposit`, and `financial_create_withdrawal` match their established baselines.
- [ ] User should now enter their desired contact email once in Profile and Save. After that it will be locked for user-side edits.
- [ ] Test Admin email change from User Management and confirm the audit log entry.
- [ ] NID failure-cleanup still requires a separate dedicated test account and Storage verification; do not test using production NID documents.
- [ ] Leaked Password Protection remains deferred as requested.

## Global Currency System (approved 2026-11-30)

### Confirmed business rules
- [x] User approved global currency implementation.
- [x] Admin-managed manual BDT/USDT exchange rate.
- [x] Currency selector controls both display currency and the wallet currency used for new ticket/game purchases.
- [x] BDT selection displays BDT values and charges the BDT wallet.
- [x] USDT selection displays converted USDT values and charges the USDT wallet.
- [x] BDT and USDT wallets remain separate; changing the selector never transfers or converts wallet balances.
- [x] Ticket prices and prize pools remain BDT-denominated base values; display values convert using the active rate.
- [x] USDT display and charging precision: 6 decimal places.
- [x] New Admin rate applies to new purchases immediately after it is saved.
- [x] Historical purchases must retain their original charged currency, charged amount, applied rate, and rate version.

### Initial repository/database audit (read-only, 2026-11-30)
- [x] Confirmed root layout currently wraps LanguageProvider and AuthProvider; CurrencyProvider is not yet present.
- [x] Confirmed SiteShell currently fetches both wallet currencies but displays only the BDT wallet balance.
- [x] Confirmed lib/financialApi.ts already supports BDT (2 decimals) and USDT (6 decimals) atomic units.
- [x] Confirmed Deposit and Withdrawal pages maintain independent local currency selectors; global integration is not yet present.
- [x] Confirmed Ticket Chart values are hard-coded BDT display strings and link to /Ticket/Purchase/.
- [x] Confirmed Ticket Purchase is currently demo-only: sold numbers are a hard-coded empty list, wallet balance is a hard-coded zero, and no purchase is persisted.
- [x] Confirmed no ticket purchase, draw, currency-rate, or rate-history tables currently exist in public schema.
- [x] Confirmed existing financial SQL functions and their current signatures are present. They are protected and must remain unchanged.
- [x] Confirmed actual Admin Panel route is app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/ (not the earlier remembered path).
- [x] Confirmed Admin App Settings is currently a FeaturePage placeholder.
- [x] Confirmed database migration history currently ends at 20261129213059 (Migration 026).

### Non-negotiable implementation constraints
- Do not alter, drop, rename, or replace any existing financial SQL function or its signature/body.
- Use new isolated numbered migration(s), new tables and new dedicated RPC/Edge Function paths for currency rates and ticket purchase.
- Keep wallet debit, ticket purchase record, number reservation, and ledger entry atomic in the new purchase transaction.
- Recalculate the purchase amount server-side from the active Admin rate; never trust client-calculated USDT amount or rate.
- Persist a snapshot of BDT base amount, charged currency, charged atomic amount, rate value/version, and purchase timestamp for each purchase.
- Never change historical purchase snapshots when the Admin rate changes.
- Ensure exposed tables have RLS enabled and narrowly scoped grants/policies; privileged purchase/rate writes must remain service-role-only behind verified Edge Function authorization.
- Save each exact migration SQL in supabase/sql-backups before applying; verify backup and migration bytes/blob hashes match before execution.
- Do not run real wallet debit or production ticket purchases as tests.

### Implementation phases
- [ ] Phase 1 — Database design: define rate/current-rate history, draw/ticket purchase and reserved-number records; define safe constraints and atomic purchase RPC without changing existing financial functions.
- [ ] Phase 2 — SQL safety: prepare migration, review SQL and privilege boundaries, save identical backup and migration files in GitHub, verify matching hashes, then apply migration.
- [ ] Phase 3 — Backend: create dedicated currency-system and ticket-purchase Edge Function paths with verified JWT, Admin role checks, server-side conversion, idempotency, and atomic purchase RPC.
- [ ] Phase 4 — Shared frontend: add root CurrencyProvider, selector, formatter/display components, persisted preference, and global header wallet display.
- [ ] Phase 5 — Page integration: migrate Ticket Chart, Ticket Purchase, Deposit, Withdrawal, and other BDT monetary displays to shared currency state while preserving BDT base accounting and method/wallet currency compatibility.
- [ ] Phase 6 — Admin rate management: replace App Settings placeholder with Admin-only manual rate management, current rate, rate history, validation, and audit logging.
- [ ] Phase 7 — Verification: static/type/build checks; verify protected financial function definitions/signatures remain unchanged; verify rate changes affect only new purchases; test conversion precision and currency isolation with non-financial assertions or isolated test fixtures only.
- [ ] Phase 8 — Final sync: update this roadmap with exact migration/backup hashes, commits, deployed Edge Function versions, completed tests, and all remaining gaps.

### Current status
- Repository and database audit completed read-only.
- No Global Currency files, SQL, database objects, Edge Functions, commits, or deployments have been changed yet.
- Initial manual rate is intentionally not assumed or seeded; Admin must enter the real rate through the new rate-management screen before USDT pricing/purchase can be enabled.
- Ticket Purchase remains demo-only until the dedicated draw and atomic purchase backend is implemented and verified.

### Phase 1–2 completion update (2026-11-30)
- [x] Created additive migration `supabase/migrations/20261129223302_global_currency_ticket_core.sql`.
- [x] Saved byte-identical SQL backup at `supabase/sql-backups/20261129223302_global_currency_ticket_core.sql`.
- [x] Verified GitHub blob SHA matches for migration and backup: `b7a362da0d6e48dbc93adf32f28e4fb6484de310`.
- [x] Applied Supabase migration `20261129223302_global_currency_ticket_core` successfully.
- [x] Verified migration appears in Supabase migration history.
- [x] Verified new tables exist with RLS enabled: `currency_rate_history`, `currency_rate_settings`, `ticket_draws`, `ticket_price_tiers`, `ticket_purchases`, `ticket_purchase_numbers`, `ticket_purchase_ledger`.
- [x] Seeded the seven existing BDT ticket price/prize-pool tiers as atomic BDT values.
- [x] Added service-role-only RPCs `currency_admin_set_rate` and `ticket_purchase_create`; the latter validates tier, draw state, exact number count, duplicate numbers, sold-number conflicts, selected wallet currency, and performs wallet debit + purchase + number reservation + purchase ledger atomically.
- [x] Ticket purchases snapshot BDT base price, BDT prize pool, charged currency/amount, and the exact applied rate history id/value for USDT purchases.
- [x] Existing `wallet_ledger` schema and allowed entry types were not modified; a dedicated `ticket_purchase_ledger` was added.
- [x] Verified baseline hashes unchanged for protected functions: `financial_create_deposit` = `11583f5f1b9ac312d2e55cac96e24be4`; `financial_create_withdrawal` = `af9be81ee5486922d361dbe9b152326b`; `financial_review_deposit` = `a44581aab0d9dac8cbf9fa78553a110d`.
- [x] Verified protected function grants remain service_role-only (no anon/authenticated execute).
- [ ] Do not treat migration application as end-to-end purchase verification. No wallet was debited and no real purchase was run.
- [ ] Security advisor reports RLS-enabled/no-policy informational findings on service-role-only tables, including the newly added tables. This is intentional for the current Edge Function-only access design; customer-facing reads must go through authenticated Edge Function endpoints.
- [ ] Leaked Password Protection remains deferred per prior user instruction.

### Remaining work after database core
- [ ] Create a dedicated currency/ticket Edge Function (or isolated new function paths) with verified JWT, server-derived user id, Admin role verification, input validation, rate/tier/draw reads, and RPC calls.
- [ ] Add Admin rate-management UI and Admin draw management; no initial exchange rate or live draw was seeded. USDT purchase remains unavailable until Admin saves a rate and a draw is configured/opened.
- [ ] Add shared CurrencyProvider/selector/formatter and integrate header, Ticket Chart, Ticket Purchase, Deposit, Withdrawal and other monetary displays.
- [ ] Add purchase history and sold-number reads through user-scoped Edge Function endpoints.
- [ ] Add isolated/non-financial test coverage for conversion rounding, idempotency, number collision handling, rate snapshots, and currency-wallet isolation.
- [ ] Re-check all protected financial function hashes after the remaining implementation and update this roadmap with commits/deployment versions.

### Phase 3 progress update (2026-11-30)
- [x] Added `supabase/functions/currency-system/index.ts` and committed it to GitHub (commit `2ee982919e58b12c3273e224d5c1cf9b3855e739`).
- [x] Deployed the new isolated Supabase Edge Function `currency-system` version 1; existing `financial` function was not modified.
- [x] Function manually verifies the access token using Supabase Auth and derives the customer id from the verified user. Admin-only actions check `app_metadata.role === 'admin'`.
- [x] Added API actions for current rate, Admin rate history/update, ticket tiers, upcoming draws, Admin draw creation/status, sold-number lookup, ticket purchase, and customer purchase history.
- [x] Ticket purchase Edge Function forwards only validated inputs and verified user id to the service-role-only atomic purchase RPC.
- [ ] Authenticated live API tests still pending. No test purchase or wallet debit has been executed.
- [ ] Admin rate and draw management UI is not yet connected; current rate remains unset and no draw is configured/open.


---

## Global Currency System & Ticket Purchase (2026-11-30)

### Approved rules
- [x] BDT and USDT are separate wallets; changing the global currency selector never converts or transfers wallet balances.
- [x] Ticket price/prize-pool accounting remains in BDT. USDT display and charging use the latest Admin-managed BDT-per-USDT rate.
- [x] New purchases snapshot charged currency, charged amount, applied rate id/value, and BDT base price/prize pool. Historical purchases do not change when the rate changes.
- [x] BDT uses 2 decimal places; USDT uses 6 decimal places. Conversion and charge calculation occur server-side.
- [x] No default exchange rate or draw was seeded. USDT purchase stays unavailable until Admin saves the real rate; all purchases stay unavailable until a draw is opened.

### Database / SQL
- [x] Additive migration `20261129223302_global_currency_ticket_core` applied successfully.
- [x] Exact migration/backup pair: `supabase/migrations/20261129223302_global_currency_ticket_core.sql` and `supabase/sql-backups/20261129223302_global_currency_ticket_core.sql`.
- [x] Additive migration `20261129223953_currency_draw_admin_atomic` applied successfully.
- [x] Exact migration/backup pair: `supabase/migrations/20261129223953_currency_draw_admin_atomic.sql` and `supabase/sql-backups/20261129223953_currency_draw_admin_atomic.sql`. The migration and backup Git blob SHA is `f6a6c948a78633be006396210456f70cab20f7a6`; both files contain the exact SQL submitted to the database.
- [x] New atomic Admin draw-create and draw-status RPCs write the draw change and audit log in one transaction.
- [x] Existing protected financial functions were not changed; previously verified hashes remain the baseline. Re-run hash verification after frontend work before declaring final verification complete.
- [x] New ticket/currency tables have RLS enabled and no direct anon/authenticated policies; access is through the authenticated Edge Function/service-role path.

### Edge Function
- [x] `currency-system` deployed ACTIVE version 2; manual bearer-token verification and Admin role check remain enabled in function code (gateway `verify_jwt=false` because the function self-verifies).
- [x] Admin draw creation/status now call the new atomic audited RPCs.
- [x] Customer ticket purchase uses the selected BDT or USDT wallet and server-side conversion; no client-supplied converted amount/rate is trusted.
- [ ] Authenticated live API tests with a dedicated test account remain pending. No production wallet debit, ticket purchase, or financial request was used as a test.

### Frontend
- [x] Added shared `CurrencyProvider` and BDT/USDT selector; preference persists in localStorage across refresh.
- [x] Site header shows the actual available balance for the selected wallet, not a converted spendable balance.
- [x] Deposit and Withdrawal pages now use the same global currency preference and continue to request payment methods for the selected wallet currency only.
- [x] Ticket Chart loads enabled ticket tiers, current rate and upcoming/open draw data from the Edge Function; hardcoded test draw time removed.
- [x] Ticket Purchase loads the selected draw, sold numbers and wallet balance from authenticated APIs and submits the 11-number purchase to the atomic server-side purchase RPC.
- [x] The same idempotency key is reused when a purchase request is retried after an uncertain network response; the key resets after success or when the number selection changes.
- [x] Admin App Settings now includes manual exchange-rate management, rate audit history, scheduled draw creation, and open/close/cancel controls.
- [x] Replaced the demo My Tickets placeholder with authenticated purchase history showing original charged currency/amount, BDT base price/prize pool, reserved numbers, and saved USDT rate snapshot.
- [x] Added My Tickets to the authenticated account drawer.
- [x] Admin draw datetime-local input is interpreted explicitly as Bangladesh UTC+06:00 rather than relying on the device timezone.
- [ ] Dedicated authenticated end-to-end regression coverage remains pending; no real wallet debit or ticket purchase was used.

### Current production configuration / safety
- [x] GitHub Actions build and GitHub Pages deploy succeeded for final Global Currency frontend commit `7e539de0d07a26df38da6f21dcea8413776ffcd1` (run `46320357464`). Build compiled, generated all 27 static pages, exported, uploaded the Pages artifact, and the deploy job succeeded.
- [x] Build emitted non-blocking lint/webpack/dependency warnings (including pre-existing `<img>` optimization and unused-variable warnings); no build errors. Review/cleanup of unrelated legacy warnings is outside this Global Currency scope.
- No actual BDT-per-USDT rate has been saved.
- No live draw has been created or opened.
- Therefore ticket purchase is intentionally not yet available in production until Admin configures both.
- No real wallet debit or ticket purchase was executed during implementation.
- GitHub Actions static-site build/deploy must complete successfully before considering the frontend published. The current deployment run is being checked; do not assume success until its conclusion is `success`.
- Supabase Security Advisor still reports informational `RLS Enabled No Policy` findings for service-role-only tables; this is intentional, not a request to add broad customer policies. Leaked Password Protection remains disabled per the earlier user decision.

### Key implementation commits
- Global provider/selector/API: `8e64839`, `7f36254`, `cf82bcf`
- Root provider and styles: `2692d0a`
- Header dual-wallet display: `a00687b`, `b064e85`
- Deposit/Withdrawal global preference: `cc4edfd`, `638316b`
- Admin currency/draw settings: `d9690df`, `3911dcdf`, `3f4e4e4`
- Ticket Chart live data: `cb58855`, `4e3c7e3`
- Ticket Purchase integration and retry-safety hardening: `0b394d6`, `965dac3`, `1a17fd5`, `3c47164`
- Atomic draw RPC migration + backup: `42428f9`, `2413a5f`
- Edge Function atomic draw integration: `cdca0e3`; deployed version 2


---

## Winner Management System (approved 2026-11-30)

### Confirmed winner rules
- [x] Random Winner selection is limited to registered profiles that have valid ticket purchases for the selected draw.
- [x] Manual Winner creation does not require website registration, an Auth login, or a ticket purchase.
- [x] Manual Profile rows and registered Profile rows are stored in the same `public.profiles` table.
- [x] Manual and Random winners are stored in the same `public.ticket_winners` history table and distinguished by `winner_type`.
- [x] Admin can set the manual winner's BDT ticket price and winner timestamp; a draw link and notes are optional.
- [x] Admin can manage the underlying rows directly in Supabase Table Editor/SQL Editor as well as use the Admin Panel.
- [x] Existing Financial SQL functions remain unchanged.

### Database and SQL safety
- [x] Added migration `supabase/migrations/20261130160000_winner_management.sql`.
- [x] Saved the exact SQL backup at `supabase/sql-backups/20261130160000_winner_management.sql` before applying.
- [x] Verified migration and backup contents and Git blob SHA are identical: `4870265ff08c74f416047ce894e52ed16da8206d`.
- [x] Applied the migration successfully to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Preserved `profiles.id` as the stable profile primary key used by existing app code; added nullable `auth_user_id` and `profile_source`, backfilled existing registered rows, and moved the Auth FK to `auth_user_id`. Manual profiles can therefore exist in `profiles` without creating fake Auth accounts.
- [x] Made profile mobile optional to allow manual profiles without forcing an invented phone number. Existing mobile format and uniqueness constraints remain in place.
- [x] Added `ticket_winners` with common Random/Manual history, purchase linkage for Random winners, manual ticket-price snapshot, winner date, optional draw and notes.
- [x] Added service-role-only RPCs `winner_admin_create_manual` and `winner_admin_pick_random`; anon/authenticated direct execute is false, service_role execute is true.
- [x] Random selection locks the draw, requires a Closed/Drawn draw, selects only ticket purchases linked to registered profiles, prevents repeated random selection for the same draw, and writes an audit log.
- [x] Manual creation atomically inserts a manual profile and a manual winner history row, with audit logging.
- [x] No real ticket purchase or wallet debit was used as a test.
- [x] Rechecked protected Financial function hashes after migration; all match the established baselines:
  - `financial_create_deposit`: `11583f5f1b9ac312d2e55cac96e24be4`
  - `financial_review_deposit`: `a44581aab0d9dac8cbf9fa78553a110d`
  - `financial_create_withdrawal`: `af9be81ee5486922d361dbe9b152326b`

### Edge Function and Admin Panel
- [x] Created and deployed isolated `winner-management` Edge Function, ACTIVE version 1. It independently validates the bearer token and requires `app_metadata.role = admin`.
- [x] Added API actions for Winner History, Draw list, Manual Profile + Winner creation, Random Winner selection, and SQL safety inspection.
- [x] Added Admin Panel route `/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Winner-Management/`.
- [x] Added Winner Management to Admin Panel home and navigation.
- [x] Manual Winner UI accepts name, optional mobile/email, custom BDT ticket price, Bangladesh-local winner date/time, optional draw, and notes.
- [x] Random Winner UI allows Admin to select a closed draw and winner count.
- [x] Winner History displays profile source, winner type, ticket price, linked draw, winner date, and customer ID.
- [x] Added SQL Safety Guard: SQL inspection only. If SQL includes CREATE/ALTER/DROP FUNCTION or PROCEDURE patterns, the UI shows a Warning popup and blocks execution. Raw SQL execution is disabled in the Admin Panel; there is no Force Run path. Other raw SQL is also blocked and must use approved parameterized operations.
- [ ] Authenticated runtime testing with a dedicated admin session remains pending. No user credentials or tokens were requested or exposed.
- [ ] GitHub Pages build/deployment for the Winner Management frontend remains pending verification.
- [ ] Supabase dashboard Table Editor/SQL Editor row-management behavior should be confirmed by the project owner; the database schema supports service-role/dashboard administration without requiring Auth identities for manual profiles.
- [ ] Test manual profile/winner creation and row display using an isolated test entry; remove test data only after explicit approval.
- [ ] Test Random Winner selection using an isolated draw and synthetic test ticket purchases only; do not create production wallet charges or use customer purchase records as test data.

- [x] Applied follow-up migration `winner_table_privileges` (database version `20261130050149`); removed anon/authenticated table privileges from `ticket_winners`, leaving service_role access only. Exact backup/migration Git blob SHA: `f53453f21de5a9124aaa42f03a54d87c56b63b2c`.
- [x] Confirmed database migration history includes both `winner_management` (`20261130045838`) and `winner_table_privileges` (`20261130050149`).
- [x] Confirmed all three existing registered profile rows were mapped to `auth_user_id=id`; no manual profile or winner test rows were inserted.
- [x] Confirmed `ticket_winners` grants no table privileges to anon/authenticated; service_role retains required access.
- [x] Rechecked protected Financial function hashes after both Winner migrations; all three tracked baseline hashes still match.


### 2026-11-30 — Manual Profile + Winner dates v2 (additive)

- **Area:** Winner Management / Manual Profile creation
- **Approval:** User explicitly asked to start the remaining Winner Management work.
- **Files changed:**
  - `supabase/sql-backups/20261130060007_winner_manual_dates_v2.sql`
  - `supabase/migrations/20261130060007_winner_manual_dates_v2.sql`
  - `supabase/functions/winner-management/index.ts`
  - `app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Winner-Management/page.tsx`
  - This roadmap.
- **Database change:** Added nullable `ticket_winners.result_at` and a new `winner_admin_create_manual_v2` function. The new function accepts and stores `profiles.created_at`, `ticket_winners.winner_at`, and `ticket_winners.result_at` independently. It inserts the manual profile and manual winner in one database transaction, records the acting Admin and supplied dates in `admin_audit_log`, validates mobile/email formats, rejects duplicate mobile/email values, and requires an Admin app-metadata role.
- **Compatibility:** Existing `winner_admin_create_manual`, `winner_admin_pick_random`, and all Financial Functions were not replaced or edited by this migration. The new function is a separate name/version; it is not granted to `anon` or `authenticated`, only `service_role`.
- **Backup discipline:** The exact SQL backup was committed before migration execution. Backup and migration Git blob SHA are identical: `2d75a22602de28990cbb5a94b6ad05fe830b8cf8`. The migration was applied successfully; Supabase migration history records version `20261130060007`, and the repository migration/backup filenames were aligned to that version.
- **Edge Function:** `winner-management` deployed ACTIVE at version 2. It continues to validate the bearer token with `auth.getUser` and checks `app_metadata.role === admin` before any action. The new manual create action calls only the new v2 RPC.
- **Admin UI:** Manual Profile + Winner form now requires three separate Bangladesh date/time inputs: Profile Created, Winner Date, and Draw/Result Date. Winner History displays the profile creation date and result date. The SQL Safety Guard is explicitly inspection-only; raw SQL execution and Force Run remain disabled. Function/procedure DDL patterns are blocked with a warning.
- **Verification performed:** Confirmed the new result column and v2 function exist; service_role has EXECUTE while authenticated and anon do not; both original winner functions remain present; Edge Function version 2 is ACTIVE; migration/backup contents are byte-identical.
- **Not yet end-to-end verified:** No real manual profile/winner was created as a test. The published GitHub Pages build, authenticated Admin form submission, exact timezone round-trip, direct Supabase Table Editor workflow, duplicate handling under concurrent requests, and SQL guard bypass-resistance still need dedicated tests. RLS advisor continues to report enabled-without-policy on `ticket_winners`; privileged Edge Function access currently uses service_role after its own Admin check.
- **Remaining risks / next action:** Run repository build/CI and authenticated UI tests with a dedicated test account and disposable test data. Review whether Table Editor direct row edits need a separate controlled audit trigger/workflow; do not loosen RLS or expose service_role. Keep the SQL guard inspection-only unless a narrowly allowlisted, transaction-safe operation API is separately implemented.


### 2026-11-30 — Standalone Manual Profile operation

- **Area:** Admin User/Profile Management
- **Files changed:** `supabase/sql-backups/20261130060202_manual_profile_create.sql`, `supabase/migrations/20261130060202_manual_profile_create.sql`, `supabase/functions/winner-management/index.ts`, and Winner Management Admin UI.
- **What changed:** Added a separate Admin Panel form to create a manual profile without creating a Winner row, without Auth registration/login, and without ticket purchase. The selected Bangladesh Profile Created Date & Time is stored directly in `profiles.created_at`. The operation validates name/mobile/email, rejects duplicate mobile/email values, sets `auth_user_id = NULL` and `profile_source = 'manual'`, and writes an Admin audit entry.
- **Database function:** Added `winner_admin_create_manual_profile` as a new function; it does not replace an existing function. EXECUTE is granted only to `service_role`; `anon` and `authenticated` are explicitly revoked.
- **Backup discipline:** Backup was committed before applying the migration. Backup and migration blob SHA are identical: `ee3f13641ca22473b0ee67b73317ccb064b8e05c`. Supabase migration history records `20261130060202_manual_profile_create`, and repository filenames are aligned with that version.
- **Edge Function:** `winner-management` is ACTIVE version 3; the handler continues to verify the bearer token and Admin app-metadata role before calling the new RPC.
- **Verification:** Confirmed both new RPCs exist, the result date column exists, and the standalone profile RPC is executable by service_role but not anon/authenticated. No test profile was inserted into production.
- **Remaining verification:** Authenticated browser submission, duplicate race/concurrency behavior, Table Editor direct row entry, and GitHub Pages build/deployment remain pending. The UI commit does not yet have a reported CI status check in GitHub.


- **Follow-up UI refinement (2026-11-30):** Winner History now shows the selected manual `result_at`; for random winners with no manual result timestamp, it falls back to the linked draw's `draw_at`. The standalone Manual Profile form is committed in the same Winner Management page. Latest UI commit: `e32ac89a6006711d0e2a9547353842082f346e2c`; latest Edge Function source commit: `96953b33e5771a14cf3c7784cb6af03b15d39610` (deployed ACTIVE version 3).
- **CI status:** GitHub combined status lookup for the latest roadmap commit returned no status checks. Do not treat the static build or GitHub Pages deployment as verified until a workflow result is available.


---

## Draw Management & Per-Draw Prize Distribution v2 (approved 2026-11-30)

### Scope and confirmed rules
- [x] Admin can configure one or more of the seven enabled ticket prices for each Draw.
- [x] Each selected ticket price has a Draw-specific Prize Pool and separate First, Second, and Third prize amounts.
- [x] Database rejects a configuration when any rank prize is non-positive or the sum of 1st+2nd+3rd exceeds that ticket tier's Prize Pool.
- [x] A Draw starts Scheduled; Admin can Open Sales, Hold Sales, Resume Sales, Close, or Cancel subject to lifecycle guards.
- [x] Admin can edit a Scheduled/Hold Draw. A separate v3 edit RPC also permits an Open Draw only when it has no ticket purchases and no winners (for safe migration of an existing unconfigured Draw).
- [x] Admin can duplicate a configured Draw for the next day; the new Draw is Scheduled and receives a copy of the prize configuration.
- [x] Ticket Chart and Ticket Purchase now request price tiers for the selected Draw; checkout uses the per-Draw Prize Pool snapshot rather than the old global prize pool.
- [x] Existing Financial Functions, legacy draw RPCs, and legacy ticket_purchase_create remain unchanged. New versioned RPCs are used by the currency-system Edge Function.

### Database and SQL safety
- [x] Added migration `20261130063333_draw_management_prize_v2`.
- [x] Saved backup before applying: `supabase/sql-backups/20261130063333_draw_management_prize_v2.sql`.
- [x] Exact backup/migration blob SHA: `0d73dfd01457ebd14d66af5295329cae9053b213`; backup and migration were fetched and verified byte-for-byte identical before execution.
- [x] Migration applied successfully to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Added RLS-enabled, service-role-only `ticket_draw_prizes` table and new service-role-only RPCs for Draw create, update, next-day duplicate, status lifecycle, and ticket purchase v2.
- [x] Added `hold` to Draw status constraints and `hold_previous_status` metadata.
- [x] Added migration `20261130063544_draw_open_edit_v3` for safe editing of an existing Open Draw only when it has no purchases or winners.
- [x] Saved exact backup `supabase/sql-backups/20261130063544_draw_open_edit_v3.sql` before applying. Backup/migration blob SHA: `52916a58f090681a72f8d515091be419e05d4f76`; byte-identical.
- [x] Migration applied successfully.
- [x] Transactional rollback test exercised create, edit, duplicate-next-day, open, hold, resume, and close RPCs. The transaction was rolled back; no test Draw or audit row persisted.
- [ ] Authenticated Admin browser tests, ticket checkout regression, and live Draw lifecycle checks remain pending.

### Frontend and Edge Function
- [x] Expanded Admin App Settings with per-Draw ticket price selection, Prize Pool and First/Second/Third prize fields, Draw edit, Hold/Resume, Close, Cancel, and Duplicate Next Day.
- [x] Added Draw-specific prize distribution to Ticket Chart and Ticket Purchase confirmation.
- [x] `currency-system` deployed ACTIVE version 5 with manual Bearer token verification and Admin role validation retained.
- [x] New Edge Function actions use the versioned Draw and ticket-purchase RPCs; the legacy functions remain in place.
- [ ] GitHub Pages build/deploy run `46367519121` for commit `2f26c978a2307e1554c2f78c52f354d80c35116a` was still pending at the last check. Do not treat the frontend as published until the workflow concludes successfully.

### Existing Draw found during implementation
- Read-only audit found one existing Draw: `MINI MEGA`, status `open`, zero ticket purchases, and zero per-Draw prize configurations.
- The existing Draw row was not changed by the migrations or tests.
- Admin can use the new Edit action on this Open Draw because it has no purchases/winners, then configure its ticket prices and all three rank prizes. The new purchase API will not sell tickets for a Draw until its per-Draw prize configuration exists.
- No production ticket purchase or wallet debit was used for testing.

### Remaining work / next phase
- [ ] Connect Winner Management to the per-Draw prize configuration: require Draw ID for new Manual Winners, record Winner Rank (1st/2nd/3rd) and prize amount, and assign Random Winners by rank without replacing the legacy winner functions.
- [x] Generate one unique Ticket ID per complete purchased ticket (one purchase containing exactly 11 numbers), linked to Draw, profile, purchase and all 11 numbers. Manual Winner entries also receive one generated Ticket ID with 11 manually supplied numbers.
- [x] Build the public Ticket Verify page using Ticket ID and Draw ID; show only safe ticket/draw/result fields and never expose profile PII.
- [ ] Run the authenticated Admin UI tests and ticket purchase flow only with isolated test accounts and controlled test data; do not debit real customer wallets.

- **Follow-up corrections (2026-11-30):** Edge Function status validation now accepts the Hold transition; deployed `currency-system` ACTIVE version 5. Open Draw edit is routed to the separate `currency_admin_update_draw_v3` RPC, which rejects edits after any purchase or winner exists.
- **Additional frontend commits:** Admin Draw UI `87413b6`, styling `28c45fe`, Ticket Chart `a49e3b9` / `6d6e9af` / `6f31c3c`, Ticket Purchase `060b9c9` / `9af6b1f`, Edge Function integration `dd85569` / `b367ace` / `1d64aea` / `8184e01`.
- **Final code status at this update:** GitHub Actions latest build run was still pending; static build/deploy must be checked after it finishes. Manual Admin UI/API test remains pending.


---

## Ranked Winners & Complete Ticket ID Verification (2026-11-30)

### Correct Ticket model
- [x] Confirmed the site's existing rule: one Ticket Purchase is a complete ticket containing 11 selected numbers. Therefore each purchase receives **one** Ticket ID, not 11 separate IDs.
- [x] Canonical table: `public.ticket_issues`; one row per purchased or manual ticket, with unique `LT-XXXXXXXXXXXXXXXX` code, Draw ID, Profile ID, optional Purchase ID, all 11 numbers, ticket price and source.
- [x] Purchase trigger creates the Ticket ID only after all 11 number rows have been inserted; backfill covers existing complete purchases.
- [x] The interim `ticket_registry` table from the first additive verification migration is retained for compatibility but no longer used as the canonical ticket identifier. Its per-number trigger was disabled; no existing data was deleted.
- [x] Ticket Purchase response and purchase history return the single Ticket ID and its 11-number set. Purchase page shows the Ticket ID, number list, Copy ID and direct Verify link.

### Winner rules
- [x] Manual Winner requires a configured Draw, ticket price configured for that Draw, exactly 11 unique numbers (1–72), Winner Rank (1st/2nd/3rd), and the existing profile/winner/result timestamps.
- [x] Manual ticket numbers are rejected if any number has already been sold or issued for that Draw.
- [x] Prize Amount is derived from that Draw's Prize Configuration for the selected ticket price and rank; it is saved atomically with the Winner.
- [x] Random selection runs only on a Closed Draw. For each configured ticket price it selects one eligible purchased ticket for each unfilled rank (1st, 2nd, 3rd). If any required rank lacks an eligible ticket, the entire operation rolls back and the Draw is not finalized.
- [x] Winner History displays rank, prize amount, single Ticket ID, all 11 numbers, Draw and profile dates. Historical winners without new ticket linkage remain visible as legacy records.

### Public Ticket Verification
- [x] Public `ticket_verify_public(draw_id, ticket_code)` RPC checks both identifiers and returns the ticket's 11 numbers, price, Draw details and winner rank/prize when applicable.
- [x] The Verify page does not expose name, mobile, email, customer ID or other profile information.
- [x] Ticket IDs generated after purchase link directly to the Verify page with Draw ID and Ticket ID prefilled.

### SQL backups and deployed services
- [x] Migration `20261130065439_winner_ticket_verification_v1` backup: `supabase/sql-backups/20261130065439_winner_ticket_verification_v1.sql`; exact backup/migration SHA `f6a20df0507541c1be1838083bb5488b32e55a88`.
- [x] Migration `20261130065918_one_ticket_one_id_v2` backup: `supabase/sql-backups/20261130065918_one_ticket_one_id_v2.sql`; exact backup/migration SHA `68dfdd8be2a712520e323a50fdc412ee69b53b3d`.
- [x] Both migrations applied successfully. Backups and migration files were fetched and verified byte-for-byte identical before application.
- [x] Added new versioned RPCs `winner_admin_create_manual_v4` and `winner_admin_pick_random_v3`; legacy Winner and Financial Functions were not replaced.
- [x] `winner-management` deployed ACTIVE version 6; `currency-system` deployed ACTIVE version 7. Deployed function source was compared with the repository source.
- [x] Rollback-only integration test covered one manual ticket with 11 numbers, two purchased tickets each with 11 numbers, automatic one-ID-per-purchase trigger, first/second/third prize allocation, Random Winner selection and public verification. Transaction rolled back; no test profile, purchase, ticket or winner remained.
- [ ] Real authenticated Admin browser test and a customer test purchase on an isolated test account remain pending; no real customer wallet was debited.

### Database state after rollback test
- [x] Existing historical Winner rows preserved.
- [x] No rollback test Draw or Ticket Issue persisted.
- [x] Existing Draw configuration was not changed by these tests.


---

## 2026-11-30 — Standalone Draw Management & Lifetime Single Winner Rule

### Draw Management
- [x] Moved Draw creation, per-Draw schedule and prize distribution out of App Settings into `app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Create-Draws-management/` with its own `page.tsx` and `page.css`.
- [x] Added Draw Management to Admin navigation. App Settings now contains Currency Settings and Rate Audit History only.
- [x] Added per-Draw Manage modal with Open Sales, Hold, Sales Close, Sales Edit, Duplicate, Next Day and Cancel actions.
- [x] Each Draw retains its own manually selected Bangladesh date/time and ticket-price prize distribution; a Draw may be scheduled 7–8 days ahead or at any future date selected by Admin.
- [x] Duplicate creates a separate next-day Draw copying prize configuration only. Next Day moves the existing Draw forward 24 hours using the guarded Draw update RPC.
- [x] Improved Edge validation messages: invalid_draw_name, invalid_draw_time and draw_time_must_be_future replace the generic invalid_draw_configuration response.

### One user can win only once
- [x] Added migration `20261130113000_lifetime_single_winner_v1` and exact SQL backup at `supabase/sql-backups/20261130113000_lifetime_single_winner_v1.sql`.
- [x] Migration and backup were verified byte-identical (Git blob SHA `21562c3501881687fb97e9ba4b588126da39c2bc`) before application; Supabase migration applied successfully.
- [x] Added unique partial index on `ticket_winners.profile_id` and new versioned RPCs `winner_admin_pick_random_v4` and `winner_admin_create_manual_v5`.
- [x] Both winner RPCs share a transaction advisory lock so concurrent manual/random winner operations cannot race. Random selection excludes any profile with an existing winner row across all Draws.
- [x] Manual Winner requires at least one contact identifier (mobile or email) and rejects a contact already present on an existing winner profile. Ticket purchase eligibility is not restricted by this rule.
- [x] Existing two historical Manual Winner rows were preserved; read-only duplicate profile audit returned no duplicate winner profiles.
- [x] Deployed `currency-system` ACTIVE version 8 and `winner-management` ACTIVE version 7 after updating the source to call the new Draw validation and Winner RPCs.
- [x] Verified the unique Winner profile index exists; both new Winner RPCs grant EXECUTE only to `service_role` (not `authenticated` or `anon`). Existing Winner History remains 2 rows across 2 distinct profiles.
- [ ] GitHub Actions static build/deploy run 728 is pending at the last check. Authenticated Admin browser checks, date/time round-trip and Draw lifecycle tests remain pending. No customer purchase or wallet debit used.


---

## 2026-11-30 — Draw Prize Pool Auto-Sum v1

- **Approval:** User explicitly approved fixing Draw Prize Pool calculation while preserving existing database functions.
- **Confirmed rule:** For each enabled ticket tier, Prize Pool must equal exactly First + Second + Third prize. The current public-facing Draw/Ticket UI displays only the First Prize; Second and Third Prize remain stored for the future Winner page.
- **Default prize scale:** For ticket prices ৳10/৳20/৳50/৳100/৳200/৳500/৳1,000, the configured defaults scale respectively to 1st prizes ৳1,00,000/৳2,00,000/৳5,00,000/৳10,00,000/৳20,00,000/৳50,00,000/৳1,00,00,000; 2nd prizes ৳10,000/৳20,000/৳50,000/৳1,00,000/৳2,00,000/৳5,00,000/৳10,00,000; 3rd prizes ৳1,000/৳2,000/৳5,000/৳10,000/৳20,000/৳50,000/৳1,00,000.
- **Frontend:** New Draw tiers now start unchecked. The configured rank prizes are prefilled from the approved scale. Prize Pool is read-only and calculated as the sum of the three ranks. Enabled tiers require all three positive prize amounts.
- **Database:** Added new currency_admin_create_draw_v3 and currency_admin_update_draw_v4 RPCs. They derive Prize Pool on the database side from the three rank prizes, so the persisted total cannot disagree with the ranks. Existing currency_admin_create_draw_v2 and currency_admin_update_draw_v3 were not replaced or edited.
- **SQL backup discipline:** Saved supabase/sql-backups/20261130150000_draw_prize_pool_sum_v1.sql and identical supabase/migrations/20261130150000_draw_prize_pool_sum_v1.sql before applying. Both fetched files were verified byte-identical; Git blob SHA: ca983475ad2f47c9fa3a66596fe1338e91632b67. Supabase migration draw_prize_pool_sum_v1 applied successfully.
- **Edge Function source:** currency-system now routes create to RPC v3 and update/Next Day to RPC v4. Source commit: db904f55c97dc3b0265e5133117873e015dc5008. Deployment and live authenticated UI checks remain pending.
- **Frontend commit:** e1faa2257af55ddbba573b6a134aa847fb12cbd2.
- **Backup/migration commits:** backup 488947fbc0559beea7093335fb8b5e41213bd2d5; migration de60e4fd4e91633b42aca2f0fc1ba637a8c37831.
- **Not yet verified:** Deploy updated currency-system, GitHub Pages CI/build, create/edit an isolated Draw through the Admin UI, and verify stored atomic amounts and Prize Pool equality. No production Draw, purchase, or wallet balance was changed by this work.

- **Deployment update:** currency-system deployed ACTIVE version 9 with the new create-v3/update-v4 RPC routing. Database permission audit confirms service_role EXECUTE=true and anon/authenticated EXECUTE=false for both new RPCs; the legacy v2/v3 RPCs remain present. A follow-up frontend fix ensures default prize amounts are prefilled on the initial form render, not only after editing/reset. Follow-up UI commit: 4f86429b6bf18e019186bdf3926fa28bbea0b323. GitHub Pages workflow run 735 is pending; authenticated Admin UI and database amount round-trip remain pending.


---

## 2026-11-30 — Ticket Chart Serial Draws, Countdown Grid & Currency Display

- **Approval:** User requested frontend improvements based on the supplied mobile screenshot.
- **Ticket Chart:** Changed the single selected Draw banner into a chronological list of all upcoming Scheduled/Open Draws. Each Draw is labeled with a sequential display serial (DRAW 01, DRAW 02, ...), ordered by its scheduled time, and loads its own configured ticket tiers. A ticket links to Purchase with that exact Draw ID. Non-open Draws remain view-only and cannot be purchased.
- **Countdown:** Each Draw banner now shows a four-cell DAYS/HRS/MIN/SEC countdown grid at its lower-right corner, updated every second.
- **Currency:** Ticket card price, Prize Pool, and rank amounts use the selected wallet currency and the latest Admin exchange rate. BDT displays BDT amounts; USDT displays BDT atomic amounts converted by the configured BDT-per-USDT rate.
- **Purchase page:** Added a selected Draw / Ticket Price / Prize Pool summary using the same shared conversion helper and active Admin rate. Existing checkout and confirmation continue to use the selected wallet currency and rate-aware display; the backend purchase request remains denominated by the selected wallet currency and does not perform an unintended wallet transfer.
- **Files changed:** app/Ticket/Chart/page.tsx, app/Ticket/chart.css, app/Ticket/Purchase/page.tsx, app/Ticket/Purchase/page.css.
- **Commits:** Chart page e74e62a83194e61789e786a418be55bdcd10e520; chart CSS 3d1b87fc06acb38bad6329abcfb0b2a332561b77 and eec73f29cfe076a874dd88f69039a1ea8f94588d; Purchase page 9fd9f291dee522dfe53a29b8df1b605651478669; Purchase CSS 250780fb85e28919fd19380abf19fb38266cbd98.
- **SQL / Edge:** No SQL or Edge Function changes were needed for this frontend-only task. Existing admin exchange rate endpoint and conversion helpers were reused.
- **Pending verification:** GitHub Actions static build/deploy, mobile browser visual check, multi-Draw ordering and timer accuracy, and BDT/USDT display comparison on both Chart and Purchase. No ticket purchase or wallet debit was performed.


---

## 2026-11-30 — Ticket Image Timer Layout & Currency Audit

- **User correction:** Remove separate Draw banner cards. Countdown must be overlaid directly on the existing ticket artwork images.
- **Frontend change:** Removed standalone Draw banner markup. Each ticket image now carries the Draw serial/name overlay and its own four-cell DAYS/HRS/MIN/SEC countdown at the lower-right. Ticket artwork remains the banner; one Draw's tiers share the same Draw target time. CSS hides the obsolete standalone banner and preserves chronological Draw grouping.
- **Currency audit — active Admin rate:** Supabase currently returns rate_bdt_per_usdt = 1.000000 (active rate ID d1c2b12c-2daf-458c-8b4b-f159ab64b8bf, updated 2026-11-30 02:58:42 UTC). This means the configured system currently treats 1 USDT as ৳1, so displayed USDT values are numerically equal to BDT values. This is the immediate reason the user's expected BDT-to-USDT display appears wrong. Do not silently alter this Admin-controlled rate; the correct BDT amount per 1 USDT must be confirmed/set in Admin App Settings.
- **Conversion code audit:** Shared frontend helper converts BDT atomic (paisa) to BDT by /100 and USDT by /100/rate_bdt_per_usdt. Purchase RPC ticket_purchase_create_v2 independently charges USDT as (ticket price BDT / rate_bdt_per_usdt) * 1,000,000 atomic USDT, records rate snapshot and charges the selected currency wallet. BDT purchases charge BDT atomic directly. The conversion formulas are consistent; the active configured rate is currently 1.000000. No test purchase or wallet debit was made.
- **SQL / database / Edge:** No SQL, migration, Edge Function, or existing financial RPC was modified for this task.
- **Latest code commits:** Chart page 499bb49f3053f9e18db0b6171ac3a44e35c453c9; chart CSS 0a526f1e24fbfc4da3bcc1f5b047871f3b7b7ded.
- **Pending:** GitHub Actions build/deploy and visual confirmation on mobile. Correct Admin exchange rate remains to be confirmed by user; no rate was changed.


---

## 2026-11-30 — Per-Draw Winner Control Center (approved implementation)

### Frontend changes
- [x] Added a Winner Control section inside each Closed Draw's Manage modal in Draw Management.
- [x] Added a read-only Winner Eligibility pre-check action and a disabled-until-ready Random Winner button.
- [x] Per-Draw action feedback is stored and displayed inside the corresponding Draw modal; Sales Close explicitly reports that winner selection is still pending.
- [x] The Draw modal refreshes its selected Draw record after status changes so the Winner Control appears immediately after Sales Close.
- [x] Winner Management no longer exposes a separate Random Winner selector; it retains Manual Profile, Manual Winner, Winner History and SQL Safety Guard, with a shortcut back to Draw Management.
- [x] App Settings source was inspected: it contains Currency Settings and Rate Audit History only; no Random Winner action exists in the current repository source.

### Eligibility pre-check and backend
- [x] Added authenticated Admin-only `winner.random.precheck` action to `winner-management` Edge Function. It reads Draw status, configured prize tiers, existing winners and purchased ticket profiles; it does not create winners or update database records.
- [x] Pre-check applies the lifetime single-winner exclusion and conservatively excludes every eligible profile from earlier ticket-price tiers before counting later tiers. This prevents the existing sequential random picker from being falsely shown as guaranteed when profiles overlap across price tiers.
- [x] Random selection continues to use the existing `winner_admin_pick_random_v4` RPC. The existing picker remains the final authority and safely rechecks eligibility at execution time.
- [x] Deployed `winner-management` ACTIVE version 11 with `verify_jwt=false` retained because the function validates the Bearer token and Admin role internally.
- [x] No SQL, migration, table, index, Financial RPC, or existing Winner RPC was changed or executed for this phase.

### Commits
- Draw Management UI: `220d1454cf23dc5f753455aa912f15414a7553f1`
- Draw modal refresh/status synchronization: `16becc86e03e60cd96c003305c92d40d40519944`
- Draw Management styles: `3661e8b137c7dc87fbdec36e8de21c30ac546391`
- Winner Management UI: `33ff8bcd9cc95295fa52ed18a799f2be9860d51b`; obsolete Random Winner handler removal: `747a50a9369928816e5ae9a1e12327ed7cd93992`
- Winner Management styles: `645c5885e7a91cb37ce157abb1d0d8929f17c204`.
- Winner Management Edge Function initial pre-check source: `73ef6ad101138d23a47787eb6e228229ef88483d`; conservative cross-tier eligibility correction: `8861376bdfb08bf63019bfb3316267e0d3bbd785`; final Edge Function type fix: `9abffa070df552ef971d6e4abd997c93f1b6210e`; stable paginated reads: `ddea4d90948c1d752e51cbc422c2d5f444a54f5f`

### Verification still required
- [x] First GitHub Actions run #765 exposed four `no-explicit-any` lint errors in Draw Management eligibility state/rendering; replaced them with explicit response types and removed an unused App Settings helper.
- [ ] Re-run production build after the typed fix and inspect remaining TypeScript/build errors.
- [ ] Verify deployed Edge Function version 8 and test pre-check using an authenticated Admin session.
- [ ] Verify a Closed Draw with insufficient eligible profiles stays Closed and creates no winners.
- [ ] Verify a sufficiently eligible isolated test Draw can be selected and becomes Drawn; do not use a live customer wallet or production ticket purchases for testing.
- [ ] Confirm GitHub Pages deployment only after the build succeeds.


---

## 2026-11-30 — Per-Draw Grid Dashboard & Individual Action Modal (user-approved)

- [x] Replaced the always-visible long Create Draw form and vertical All Draws list with a dedicated Draw Management dashboard.
- [x] Each Draw is displayed as an individual grid card with its own status, Bangladesh date/time, ticket prices and prize-pool summary.
- [x] Added a separate Create Draw entry point. Create and Edit forms now open in a dedicated modal; existing tier enablement, prize calculations, validation and create/update API actions are retained.
- [x] Each Draw card opens its own Management modal. The modal shows that Draw's schedule and prize configuration summary and provides separate actions in a three-column button grid.
- [x] Per-Draw actions remain independently scoped: Open/Resume Sales, Hold Sales, Sales Close, Edit Date & Prizes, Duplicate Draw, Next Day and Cancel Draw. Closed Draws retain their own Winner Eligibility pre-check and Random Winner action.
- [x] Added confirmation before Cancel and retained per-Draw success/error feedback.
- [x] No SQL, migration, database table, RPC, financial function, or Supabase Edge Function was changed or executed for this UI redesign.
- [ ] Verify GitHub Actions build and Pages deployment for the two UI commits; perform mobile visual check and authenticated Admin lifecycle tests.
- Frontend commits: dashboard/modal logic `20e391463c63a429750343d7a131c052a7f2c864`; dashboard and modal styling `36eedd0e694db6ab9acc86fcca795500dfeeddb3`.


---

## 2026-11-30 — Manual Winner Auto Tier & Ticket Allocation (additive v1)

### User-approved behavior
- [x] Admin inputs Full Name, Mobile (required), optional Email, Profile Created Date, Related Draw, Winner Rank, Winner Date, Draw / Result Date, and optional notes.
- [x] Admin does not choose Ticket Price or enter Ticket Numbers.
- [x] Server chooses the configured tier with the highest prize for the selected rank; ties choose the lower Ticket Price.
- [x] Server generates 11 unused numbers within the Draw's configured number range and creates the canonical ticket_issues row, Ticket ID, Manual Winner row, and audit record.
- [x] Lifetime one-winner contact check remains enforced.

### Existing SQL preservation and additive migration
- [x] Added 20261130170000_manual_winner_auto_ticket_v1.sql and identical backup at supabase/sql-backups/20261130170000_manual_winner_auto_ticket_v1.sql.
- [x] Fetched both files after creation and verified byte-for-byte identity; Git blob SHA: 495d3bfe958069042b1e0d6666063ae610ff0318.
- [x] Applied Supabase migration manual_winner_auto_ticket_v1 successfully (database migration version recorded as 20261130114432).
- [x] Added new winner_admin_create_manual_v6; old winner_admin_create_manual_v5, winner_admin_pick_random_v4, and ticket_purchase_create were not replaced or dropped by this migration.
- [x] Added a new ticket_issues AFTER INSERT trigger to populate the existing unique per-Draw number registry for both Purchase and Manual tickets. No existing trigger/function was replaced or dropped.
- [x] Backfilled the 3 existing purchased Ticket Issues into 33 per-number registry rows. Read-only checks: 0 missing registry numbers, 0 invalid Purchase-number links, and exactly 1 new trigger.
- [x] New v6 RPC EXECUTE is granted only to service_role; anon and authenticated have no EXECUTE permission. Trigger function direct EXECUTE is revoked from client roles.
- [x] Existing Purchase RPC remains the same signature; new registry unique index rejects any concurrent Purchase/Manual number collision without modifying the Purchase RPC definition.

### Application integration
- [x] Winner Management form removes Ticket Price and Ticket Numbers inputs; Mobile is required and Email optional.
- [x] UI displays server-returned Ticket ID, 11 numbers, selected Ticket Price, Winner Rank and Prize after successful creation.
- [x] winner-management Edge Function now calls winner_admin_create_manual_v6; deployed ACTIVE version 12 with verify_jwt=false retained because Bearer/Admin validation remains inside the handler.
- [x] GitHub commits: migration d5bdd83454b263c9fd7140f5cef796b237e14543; backup c6783f4b24fb002ee6f5026ba8ff3f546df376c2; UI 31c367321375a03f2907bece51b42260703c1ac1; Edge source b67e6e82d3e3b2e3630950f13275b9968c220c66.

### Still pending verification
- [ ] Run GitHub Actions build and confirm GitHub Pages deployment for the UI change.
- [ ] Perform authenticated Admin browser test using a dedicated test identity and an isolated Draw.
- [ ] Run a rollback-only database integration test for the new v6 RPC, registry trigger, tier selection, generated 11-number ticket and audit row; no production winner was created during this implementation.
- [ ] Verify the next real Purchase writes all 11 per-number registry rows and that a deliberate collision is rejected in a rollback-only test.
- No existing SQL Function was altered, replaced, dropped or renamed by this migration.


### 2026-11-30 — Remove unused Manual Profile Only UI
- [x] Removed the standalone Manual Profile Only form and its `profile.manual.create` UI handler from Winner Management, as requested.
- [x] Winner creation form remains the only manual profile-creation path; Mobile remains required and Email optional.
- [x] Updated explanatory copy and SQL safety heading to remove references to the deleted standalone profile feature.
- [ ] Verify GitHub Actions build/deployment for removal commit `68666d5771cf70ca4080d7ca638c39cb8c7acd7f`.


### 2026-11-30 — Fix Manual Winner Bangladesh Mobile Validation
- [x] Identified incorrect backslash escaping in `winner_admin_create_manual_v6` Bangladesh mobile regex; valid `+8801XXXXXXXXX` numbers were rejected.
- [x] Added additive migration `supabase/migrations/20261130183000_fix_manual_winner_mobile_regex.sql` and identical backup `supabase/sql-backups/20261130183000_fix_manual_winner_mobile_regex.sql`.
- [x] Fetched both files after creation and verified byte-for-byte identity; Git blob SHA: `f6f56673828a5a1282a328403b3cd4201a0de75a`.
- [x] Applied migration successfully; it only replaces the new v6 function definition and uses `[+]` to match a literal plus without backslash escaping.
- [x] Rollback-only integration test passed: valid `+8801912345678` accepted; invalid operator/length samples rejected; first-prize tier selected correctly; 11 unique numbers generated; 11 registry rows and one audit row observed inside the test transaction.
- [x] Test transaction intentionally rolled back; post-test counts unchanged (2 winners, 2 manual profiles, 0 manual issues, 0 v6 audit rows, 0 manual registry rows).


### 2026-11-30 — Typeable Bangladesh Date & Time Inputs
- [x] Replaced all three native `datetime-local` scroll-wheel pickers in Manual Winner with ordinary text inputs; Admin can type date/time directly without scrolling.
- [x] Input format is `DD/MM/YYYY HH:MM` using 24-hour time and Bangladesh timezone (UTC+06:00).
- [x] Added strict date/time validation before sending the request; invalid dates, times or format are rejected with a clear message.
- [x] Frontend commit: `42f304bf3fe5fe849dd831e4629a85e49bb41ce4`.
- [ ] Verify GitHub Actions build and Pages deployment, then confirm typed date/time behavior on Android Chrome.


### 2026-11-30 — Screenshot Review: Date Parser Build Fix & Cancelled Draw Filter
- [x] Screenshot review identified a Cancelled Draw appearing in the Manual Winner selector; excluded cancelled Draws from selectable options.
- [x] GitHub Actions #784 exposed an invalid escaped regex literal in the new typed date parser. Corrected it to use digit character classes and valid slash escapes.
- [x] Fix commit: `35bd61a56da27f9e65f1b0da85a9d5cec601830e`.
- [ ] Confirm a fresh GitHub Actions build passes and GitHub Pages deploys before asking user to retest on Android.


### 2026-11-30 — Deep Fix: Bangladesh Mobile Validation in Winner Edge Function
- [x] Root cause confirmed in deployed `winner-management` Edge Function v12: both `profile.manual.create` and `winner.manual.create` used an over-escaped JavaScript regex, so valid numbers beginning with `+880` were rejected. This was separate from the previously corrected database RPC regex.
- [x] Added a shared normalizer accepting `+8801XXXXXXXXX`, `8801XXXXXXXXX`, `01XXXXXXXXX`, and common spaces/hyphens/parentheses; validates Bangladesh operator prefixes 13–19 and canonicalizes to `+880...`.
- [x] Corrected adjacent email regex escaping in the same Edge Function.
- [x] Removed the old hard-coded mobile validation branch from both manual-profile and manual-winner actions.
- [x] Updated source: `supabase/functions/winner-management/index.ts`; commits `4c7b406aa4a960d431870c165d2c339d5b0ac58b` and `435495e9dec14c63f845472d0d12bbacae2b2541`.
- [x] Deployed and fetched back Supabase Edge Function `winner-management` v14 (ACTIVE); confirmed old error text and legacy regex are absent from deployed source.
- [x] Normalization checks passed for `+8801752555369`, `01752555369`, `8801752555369`, and `+880 1752-555369`; invalid operator and length rejected.
- [ ] Authenticated Admin browser submit test remains pending; no real winner was created.


---

## 2026-11-30 — Public Winner Results Page (user-approved)

### Frontend
- [x] Replaced the sample Winner Results placeholder with a responsive public results page.
- [x] Added the seven configured Ticket Price selectors (৳10, ৳20, ৳50, ৳100, ৳200, ৳500, ৳1000) and the three Winner Rank selectors.
- [x] Results are requested only after both Ticket Price and Winner Rank are selected.
- [x] Displays Winner Name, all ticket numbers, Ticket ID, Ticket Price, Prize Amount, Draw Name and Draw Date.
- [x] Shows all matching Draw records in chronological order; empty result state is “No Winner Found”.
- [x] Frontend contains only the Supabase publishable key, which is intended for public client use; no service-role key, admin token, SQL access or write action is present.

### Edge Function and privacy boundary
- [x] Added `public.winners.list` to the existing `winner-management/index.ts`; no separate Edge Function was created.
- [x] Public action is handled before the existing Admin Bearer-token gate; all existing Admin actions remain behind the original authentication and `app_metadata.role === admin` checks.
- [x] Server validates Ticket Price against the seven allowed atomic values and Winner Rank against first/second/third.
- [x] Backend reads only the matching winners and the minimum related fields; public response is explicitly allowlisted.
- [x] Public response excludes mobile, email, profile ID, notes, purchase ID, internal winner ID, audit information and other private fields.
- [x] Public action is read-only. It contains no insert, update, delete or RPC call.
- [x] Deployed `winner-management` ACTIVE version 15 with the existing `verify_jwt=false` setting retained; the public action does not require a user session and Admin actions still validate Bearer token and Admin role inside the handler.

### SQL and safeguards
- [x] No SQL schema change was required; no migration was created or applied.
- [x] No existing SQL Function, Trigger, Policy or table was modified, replaced, dropped or renamed.
- [x] No SQL backup was fabricated because no SQL was changed.
- [ ] Verify the public API response against live records and confirm private fields are absent from the actual network response.
- [ ] Run GitHub Actions build and confirm GitHub Pages deployment; perform mobile browser visual verification.
- [x] Added 100-record server pagination and a Load More Winners control so the public archive can continue through all matching records without a fixed total-record cap.

### GitHub commits
- Edge Function source: `be7145225c03e17d88673e81f7113177373228d6`; pagination correction: `7d80131bacbb4aedf0bdc1c4e0f6df8a1afa9b03`
- Winner Results page: `57566366c2ade923cd15ca71ec6b0983f2877678`; paginated archive: `f21efd48a0cc8feabffb602192c861b3c89465be`
- Winner Results CSS: `b609c3a0b587e15c9b4501519fa4024f631b5501`; pagination button: `6c79455cd7c0db7386b91d03c89fb43a354cb3f5`

 
## Historical Winner Import (approved 2026-11-30)

### Confirmed requirements and safety boundaries
- [x] User approved starting the Historical Winner Import work.
- [x] Source data is handwritten notebook records; first pilot is limited to three sample winners.
- [x] The supplied Date field is the winner date/time, interpreted in Asia/Dhaka.
- [x] Prize amount is derived from the configured prize for the supplied rank; it is not manually entered.
- [x] Preserve the supplied historical ticket price; do not select a different price tier automatically.
- [x] Do not invent ticket numbers when the handwritten source does not provide them.
- [x] Do not link 2025 historical records to the currently configured 2026 BANGLADESH SUPER MEGA draw.
- [x] Existing SQL functions are protected: no DROP, ALTER, rename, or CREATE OR REPLACE of existing functions.
- [x] SQL migration and its exact backup must both be committed to GitHub and verified byte-for-byte before any SQL execution.
- [x] Roadmap must be updated on GitHub with implementation, verification, and remaining work.
- [ ] No production historical winner records have been imported yet.

### Read-only audit
- [x] Confirmed current configured BANGLADESH SUPER MEGA draw is scheduled for 2026-12-06 18:30 UTC; it is not the 2025 historical draw.
- [x] Confirmed current 1000 BDT tier prize values: first 10,000,000 BDT; second 1,000,000 BDT; third 100,000 BDT.
- [x] Confirmed the existing winner_admin_create_manual_v6 function requires a live draw and creates a new ticket; it is unsuitable for importing historical records with an explicit historical ticket price and no original ticket numbers.
- [x] Captured current function definition fingerprint for winner_admin_create_manual_v6: md5 ab399cf36953e58c36d0cedfb51291fa.
- [x] Confirmed profiles has a unique canonical Bangladesh mobile constraint; duplicate checks must be repeated transactionally at import time.
- [x] Database migration history currently ends at 20261130121354. Later migration files in the repository are not assumed applied.

### Phase 1 — Additive import schema
- [x] Created feature branch: feature/historical-winner-import.
- [x] Added migration: supabase/migrations/20261130223000_historical_winner_import_v1.sql.
- [x] Added exact SQL backup: supabase/sql-backups/20261130223000_historical_winner_import_v1.sql.
- [x] Fetched both files back from GitHub and verified identical contents and Git blob SHA: b5245edcc9b2b744d7f91766f3a5eb9c9578d864.
- [x] Schema is isolated in private; import batches, staging rows, and historical_winners are separate from ticket_winners and ticket_draws.
- [x] Historical winner table does not store fabricated ticket numbers or require a live draw foreign key.
- [ ] Migration has NOT been applied to Supabase. SQL execution awaits separate approval after review.

### Remaining implementation phases
- [ ] Phase 2 — Build authenticated Admin-only preview/validation/import actions with transactional duplicate checks and idempotency.
- [ ] Phase 3 — Add the Historical Import UI to Admin Panel, preserving existing manual/random winner workflows.
- [ ] Phase 4 — Integrate historical records into public winner results without exposing mobile numbers or private profile fields.
- [ ] Phase 5 — Verify rank-prize mapping, supplied ticket-price preservation, Bangladesh time conversion, duplicate handling, rollback behavior, and existing function fingerprints.
- [ ] Phase 6 — Review and approve migration, apply only after GitHub backup equality is reconfirmed; then verify schema, RLS, grants, and advisors.
- [ ] Phase 7 — Import only the three pilot rows after separate confirmation; verify counts and public display before the remaining 148 records are entered.
- [ ] Phase 8 — Update this roadmap with exact commit/deployment/test results and outstanding gaps.

### Current status (2026-11-30)
- GitHub changes are isolated on feature/historical-winner-import; main has not been changed.
- SQL migration and backup are present and identical on the feature branch.
- No SQL has been executed, no Edge Function deployed, and no winner/profile rows have been inserted.
- Existing SQL functions have not been modified.

 
### Historical Winner Import — implementation update (2026-11-30)
- [x] Added a dedicated Admin-only Historical Winner Import panel to Winner Management.
- [x] Added editable multi-row pilot entry, Bangladesh date parsing (DD/MM/YYYY hh:mm am/pm), and preview/validation before import.
- [x] Added authenticated Edge Function actions: historical.batch.create, historical.batch.preview, historical.batch.import, historical.winners.list.
- [x] Preview preserves the supplied ticket price and resolves prize amount by the matching configured Draw Name + exact ticket price + rank.
- [x] Existing profile mobile matches and repeated mobiles in a batch are marked duplicate; automatic profile merging is disabled.
- [x] Added a separate atomic commit RPC, public.historical_winner_import_commit_v1; it is a new function and is not CREATE OR REPLACE.
- [x] The commit RPC verifies the Admin app_metadata role, locks the batch, requires every row to be valid, and creates profiles + historical winner records in one transaction.
- [x] Public Winner Results API now merges historical records with live winners; historical entries are labeled and missing ticket numbers/IDs are shown as unavailable rather than fabricated.
- [x] Admin history view lists imported historical entries.
- [x] Migration 20261130223000_historical_winner_import_v1 and its backup are identical; Git blob SHA 7a2a64c6649899dbda1fc845e60939cf7aa44853.
- [x] Migration 20261130223100_historical_winner_import_commit_v1 and its backup are identical; Git blob SHA 903636ad39008c656d3bf129dcea0dc13d93abd1.
- [x] Rechecked existing winner_admin_create_manual_v6 after source changes; definition MD5 remains ab399cf36953e58c36d0cedfb51291fa, SECURITY DEFINER remains true, owner postgres, execute ACL remains postgres + service_role.
- [ ] Apply the two new migrations only after final SQL review and explicit execution approval. No SQL was executed in this implementation phase.
- [ ] Deploy winner-management Edge Function after migrations are applied.
- [ ] Run Admin preview against the three supplied sample records; verify expected prize and date/time before importing.
- [ ] Import the pilot batch only after the preview is approved; then verify profile/winner counts and public results.
- [ ] Run TypeScript/build checks and authenticated browser testing; not yet verified in this phase.
- [ ] Create/merge a pull request only after review; main branch and live deployment remain unchanged.

- [x] Added an editable 3-row sample pilot form with add/remove controls and Bangladesh 12-hour AM/PM date parsing.
- [x] Added a batch preview table with rank-derived prize, exact ticket price, date/time, and per-row validation status; Import remains disabled unless every row is valid.
- [x] Added an Admin confirmation step before the atomic import action.
- [x] Public Winner Results page now distinguishes Historical Record and displays “Not recorded” / “Not available” for ticket numbers and IDs not present in the notebook.
- [x] Rechecked historical commit RPC and all batch actions are behind the existing verified Admin bearer-token gate in winner-management.
- [x] Corrected the historical date parser regex after source review.
- [x] Rechecked the protected existing manual winner function after the latest changes; MD5 remains ab399cf36953e58c36d0cedfb51291fa.
- [ ] No frontend build, Edge Function deployment, database migration, or pilot import has been run yet.


---

## 2026-12-01 — Historical Winner Import v2 Profile-ID Fix

### Root cause and correction
- [x] Rollback-only import-path test exposed SQLSTATE 23502: `profiles.id` is NOT NULL and has no default; v1 attempted to insert a profile without supplying `id`.
- [x] Confirmed the established manual-profile pattern in the database: explicit `gen_random_uuid()`, `auth_user_id = null`, `profile_source = 'manual'`, `account_status = 'active'`, and an `admin_audit_log` entry.
- [x] Added new additive RPC `public.historical_winner_import_commit_v2(uuid, uuid)`; v1 and all existing functions are preserved unchanged.
- [x] v2 explicitly supplies the profile UUID, captures the generated customer_id, writes the corresponding audit entry, and then creates the historical winner in the same transaction.
- [x] EXECUTE is revoked from PUBLIC, anon and authenticated; granted only to service_role.
- [x] Added migration `supabase/migrations/20261201010000_historical_winner_import_commit_v2.sql`.
- [x] Added matching backup `supabase/sql-backups/20261201010000_historical_winner_import_commit_v2.sql`.
- [x] Fetched both files back from GitHub and verified byte-for-byte equality; matching Git blob SHA: `9a641c6013acb5c3ee1897e04267c576842da3a9`.
- [x] Updated `supabase/functions/winner-management/index.ts` so `historical.batch.import` calls v2 instead of v1; fetched back and verified the exact source.
- [x] Changes were committed directly to the existing default branch; no new branch was created.

### Not yet authorized / pending
- [ ] Apply the v2 SQL migration to Supabase — requires separate explicit approval after review.
- [ ] Deploy the updated `winner-management` Edge Function — requires separate explicit approval.
- [ ] Run rollback-only import-path test against v2 after migration and deployment; confirm profile, audit, winner and staged-row changes all roll back.
- [ ] Recheck the protected `winner_admin_create_manual_v6` function fingerprint and v1 function definition/ACL remain unchanged.
- [ ] Actual pilot import remains blocked pending a separate explicit approval; current validated batch must remain at imported_count 0.


### v2 Apply, Deploy & Rollback Verification (2026-12-01)
- [x] Re-fetched migration and backup immediately before execution; byte-for-byte equal, Git blob SHA `9a641c6013acb5c3ee1897e04267c576842da3a9`.
- [x] Applied migration `historical_winner_import_commit_v2` successfully to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Deployed `winner-management` Edge Function version 18 (ACTIVE); `verify_jwt=false` preserved because Bearer-token and Admin-role checks remain in the handler.
- [x] Fetched deployed function and confirmed the historical import action calls `historical_winner_import_commit_v2`.
- [x] Rollback-only integration test passed: v2 completed the three-row import path inside a rollback subtransaction; deliberate test exception rolled back every write.
- [x] Post-rollback read-only verification: batch remains `validated`; valid staged rows 3; imported staged rows 0; historical winners 0; profiles created 0; audit rows created 0.
- [x] Protected `winner_admin_create_manual_v6` definition MD5 remains `ab399cf36953e58c36d0cedfb51291fa`; ACL remains postgres + service_role.
- [x] v1 remains present and unchanged by this corrective migration; its ACL remains postgres + service_role.
- [ ] Actual import of the three pilot winners is NOT performed; it requires separate explicit user approval.


### 2026-12-01 — Three-Row Historical Winner Pilot Imported
- [x] User explicitly approved the permanent import of the three validated pilot rows.
- [x] Executed only batch `5b2ae37b-78c1-4a91-a2a7-0902767355ea` through `historical_winner_import_commit_v2`; result status `imported`, imported_count 3.
- [x] Read-only post-import verification: batch status `imported`; row_count 3; imported_count 3; 3 staged rows marked imported; 3 historical_winner records; 3 linked profiles.
- [x] Verified the three historical winner records preserve the supplied names, canonical mobiles, BANGLADESH SUPER MEGA label, first rank, 1000 BDT ticket price, 10,000,000 BDT prize amount, and historical timestamps.
- [x] Verified three `profile.manual.create` audit entries were written with the batch ID and import-row references.
- [x] No live ticket draw, ticket purchase, wallet balance, or financial ledger was changed by this import.
- [x] No additional pilot or remaining historical records were imported.


---

## 2026-12-01 — Historical Winner Archive Reference Tickets v1

### SQL and safeguards
- [x] Added isolated table `public.historical_winner_tickets`; it is separate from live `ticket_issues`, `ticket_draws`, and `ticket_registry`.
- [x] Added Admin-only RPC `historical_winner_ticket_generate_v1(uuid)` and public read-only verifier `historical_ticket_verify_public_v1(text)`; both are new versioned functions.
- [x] Migration and backup: `20261201020000_historical_winner_reference_tickets_v1.sql`; fetched back from GitHub and verified byte-for-byte identical. Git blob SHA: `1242aafb5498cba625fa960e429799a6224273ac`.
- [x] Applied the migration to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Generated three separate archive reference tickets for the three previously imported historical winners. Each has an `LTH-` Ticket ID and 11 unique generated numbers in the 1–72 range.
- [x] Explicitly marked every reference as `system_generated_archive_reference`; audit details state `original_ticket_data_recovered=false`. These are not claimed to be the original notebook/ticket numbers.
- [x] Read-only verification: 3 archive tickets; each contains exactly 11 distinct numbers; 0 live `ticket_issues` were created for the historical profiles.
- [x] Function privileges verified: generator EXECUTE only for service_role; public verifier EXECUTE for anon, authenticated and service_role.
- [x] Protected `winner_admin_create_manual_v6` fingerprint remains `ab399cf36953e58c36d0cedfb51291fa`.

### Application integration
- [x] Admin Winner Management now lists archive Ticket IDs/numbers and provides an explicit action to generate missing archive references for later historical imports.
- [x] Public Winner Results labels generated archive numbers/IDs distinctly and displays a disclosure that they were not recovered from original records.
- [x] Ticket verification page accepts `LTH-` archive references without requiring a live Draw ID and calls the separate read-only historical verifier.
- [x] Updated `winner-management` Edge Function; ACTIVE version 19, `verify_jwt=false` preserved. Admin actions still require verified Bearer token and Admin role.
- [ ] GitHub Actions build / Pages deployment and authenticated browser verification remain pending.
- [ ] Verify public ticket lookup in browser and inspect the actual public API response for absence of personal/private fields.
- [ ] CSV file upload is not implemented in this release; current Admin importer remains the existing editable multi-row batch UI. No CSV capability is claimed.
- [x] No live draw, live ticket, purchase, wallet balance, or financial ledger was changed by archive reference generation.
- [x] No existing SQL function was replaced, altered, dropped, or renamed.


---

## 2026-12-01 — Historical Winner CSV Upload v1

### Admin CSV upload
- [x] Added CSV file selection to the existing Historical Winner Import panel; retained the editable multi-row importer.
- [x] Added downloadable CSV template with the exact header order: `winner_name,mobile,draw_name,winner_rank,ticket_price_bdt,winner_at`.
- [x] Supports UTF-8 (including BOM), CRLF/LF line endings, quoted CSV fields, and escaped double quotes.
- [x] Enforces a 1 MB file-size limit and a maximum of 200 non-empty data rows.
- [x] Requires the exact six-column header and validates column count for every data row before loading rows into the preview form.
- [x] CSV import populates the existing preview workflow; no database write occurs merely by selecting a file.
- [x] Preview continues to use the authenticated Admin Edge Function, Bangladesh mobile normalization, configured draw/rank/ticket-price prize matching, and per-row duplicate/error checks.
- [x] Import remains disabled unless every row is valid; permanent import still uses the existing atomic `historical_winner_import_commit_v2` RPC.
- [x] No new SQL, table, policy, trigger, or database function was required; no SQL was executed.
- [x] No live draw, live ticket, wallet, or financial ledger data was changed.
- [ ] GitHub Actions build/deploy and Admin browser test with a real sample CSV remain pending.
- [ ] Verify malformed CSV, duplicate mobile, invalid date, and 201-row rejection in the deployed Admin UI.
- [ ] No historical CSV has been imported by this UI change.


---

## 2026-12-01 — Atomic Historical Import + Archive Ticket Generation v3

### Root cause and implementation
- [x] Confirmed the CSV Import action called `historical_winner_import_commit_v2`, which created profiles and historical winner rows but did not create archive ticket rows.
- [x] Added new additive RPC `public.historical_winner_import_commit_v3(uuid, uuid)`; v1 and v2 remain untouched.
- [x] v3 creates Profile + Historical Winner + LTH archive Ticket ID + 11 distinct generated numbers + audit records + imported batch state in one transaction. Any failure rolls back the entire import.
- [x] Every generated reference is marked `system_generated_archive_reference`; audit explicitly records `original_ticket_data_recovered=false`.
- [x] Function uses an empty search_path, verifies `raw_app_meta_data.role=admin`, and EXECUTE is granted only to `service_role`.
- [x] Exact migration and SQL backup: `20261201030000_historical_winner_import_commit_v3.sql`; fetched both from GitHub and verified byte-for-byte identical, blob SHA `e211836bd4306291fd075031e4edced70c5c68da`.
- [x] Applied migration to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Updated Winner Management Edge Function to call v3 for every new historical batch import.
- [x] Removed the separate “Generate Missing Archive References” UI action; the imported history view now explains that reference tickets are generated during import.
- [x] Generated archive references for the 27 previously imported winners; post-check shows 30 historical winners, 30 archive tickets, and 0 missing ticket rows.
- [ ] Deploy the updated `winner-management` Edge Function and verify the active version.
- [ ] Verify a future import end-to-end, including rollback behavior, in a safe test batch before relying on production use.
- [ ] Run GitHub Pages build and Admin browser verification.
- [x] No existing SQL function was replaced, altered, dropped, or renamed; no branch was created.

- [x] Post-generation read-only verification: 30 historical winners, 30 archive reference tickets, 0 missing; all 30 references have exactly 11 distinct numbers and source `system_generated_archive_reference`.
- [x] Confirmed `historical_winner_import_commit_v2` and `historical_winner_ticket_generate_v1` remain present; protected `winner_admin_create_manual_v6` fingerprint remains `ab399cf36953e58c36d0cedfb51291fa`.
- [x] v3 ACL verified: owner postgres; EXECUTE only postgres + service_role (no PUBLIC/anon/authenticated).
- [ ] Supabase security advisor still reports pre-existing public ticket-verification SECURITY DEFINER RPC warnings and unrelated RLS/no-policy INFO findings; these were not modified in this task.


## 2026-12-01 — Historical Winner Import Admin UX

- [x] Moved Choose CSV File, Download CSV Template, and Imported History controls into a compact three-column toolbar at the top of the Historical Winner Import panel.
- [x] Moved Preview & Validate Batch directly under the CSV upload area so admins do not need to scroll through the full row list to reach it.
- [x] Added an Imported History clock control; successfully imported winners are kept in the collapsed history view instead of occupying the active import-entry list.
- [x] Validation errors and duplicates are sorted to the top of the editable row list after preview; each flagged row shows its validation message and can be edited or removed.
- [x] Kept Add Record and validation controls close to the CSV area; mobile layout retains three compact top controls and stacks the CSV actions.
- [ ] Verify GitHub Actions Pages build and visually test the mobile Admin page after deployment.


## 2026-12-01 — Public Winner Results Page UX + Pagination

- [x] Removed the RESULT ARCHIVE label, selected rank/ticket-price archive heading, and winner-count heading from the results list.
- [x] Removed the numbered `#000`-style serial label from each winner card.
- [x] Removed the generated archive-reference disclosure paragraph and the separate Historical Record badge from the public card; generated reference numbers/IDs remain visibly distinguished by their field labels.
- [x] Changed public winner ordering to newest draw date first, with descending result/winner timestamps as query ordering.
- [x] Changed public winner pagination to 10 records per page; the existing Load more control requests the next 10 and is hidden when no further records exist.
- [x] Updated the button label to `Load more...`.
- [x] Updated only the Winner Results page and the public list branch of the existing winner-management Edge Function; no SQL, tables, policies, or database functions were changed.
- [x] Deployed the updated `winner-management` Edge Function to Supabase; active version 21 verified with `verify_jwt=false`, 10-record pagination, and newest-first sorting.
- [ ] Run GitHub Pages build and verify the Winner Results page on mobile and desktop.
- [ ] Confirm the Load more control disappears after the final result page.
- [x] No branch was created; changes were committed directly to `main`.


---

## 2026-12-02 — Separate BDT / USDT Draw Prize Pools (approved)

### Confirmed business rules
- [x] BDT and USDT have completely separate prize pools and winner-selection eligibility.
- [x] BDT pool: only tickets purchased with BDT are eligible; prize is credited to the BDT wallet.
- [x] USDT pool: only tickets purchased with USDT are eligible; Admin configures prize amounts in BDT, then each winning ticket's prize is converted to USDT using that specific purchase's immutable Admin rate snapshot.
- [x] Admin rate changes must never retroactively change an existing ticket's USDT prize.
- [x] Currency selection/display preference is not itself proof of a ticket's purchase currency; the server-side purchase record is authoritative.
- [x] Existing SQL functions, signatures, and bodies must remain unchanged. All database changes must be additive in new versioned migrations/functions.

### Read-only re-audit at implementation start
- [x] Confirmed purchase records store charged_currency, charged_amount_atomic, rate_history_id, and rate_bdt_per_usdt_snapshot.
- [x] Confirmed ticket_issues and ticket_registry currently do not carry the purchase currency/rate snapshot; ticket_issues is the canonical one-ticket-per-purchase record and an existing trigger mirrors it into ticket_registry.
- [x] Confirmed ticket_draw_prizes and ticket_winners currently store only BDT prize amounts.
- [x] Confirmed winner_admin_pick_random_v4 selects from ticket_issues by Draw and BDT ticket tier only; it does not partition eligibility by purchase currency and does not credit the wallet.
- [x] Confirmed wallet_ledger currently has no winner-prize entry type and its entry/reference constraints currently allow only deposit/withdrawal/admin types.
- [x] Confirmed the current Draw Admin UI and currency-system/winner-management Edge Functions call the existing BDT-only draw/winner RPC paths.
- [x] No database rows, wallet balances, ledger entries, existing functions, or deployments were changed during this re-audit.

### Implementation phases
- [x] Phase 1 — Designed additive currency-aware winner storage, purchase-currency linkage through canonical ticket_issues.purchase_id → ticket_purchases, purchase-rate snapshots, same-currency payout, and legacy/manual ticket isolation.
- [x] Phase 2 — Added four new versioned migrations and exact SQL backups; every backup and migration was fetched from GitHub and verified byte-for-byte before each apply.
- [x] Phase 3 — Added service-role-only precheck and random-winner payout RPCs; added currency-aware Winner Management Edge Function actions. Existing purchase, draw, manual-winner, legacy random-winner, and financial RPC definitions remain unchanged.
- [x] Phase 4 — Updated Draw Admin to show independent BDT/USDT precheck and winner-selection controls; updated Admin and public Winner Results to show the actual payout currency; clarified purchase-time rate snapshot on Ticket Chart.
- [x] Phase 5 — Verified schema, ledger constraints, RPC grants, old-function hashes, and read-only BDT/USDT prechecks on an existing closed Draw. No customer wallet was credited/debited and no Winner was selected during verification.
- [ ] Phase 6 — GitHub Actions / GitHub Pages build and deployed-browser UI verification remain pending because the latest commit has no reported status checks in the available GitHub status response.

### SQL migration and backup verification
- [x] 20261202010000_currency_separated_winner_payout_v1.sql and matching backup — identical Git blob SHA: 7c6de33fba4de1b3cae9c7c18456a59a92eb3e59; applied successfully.
- [x] 20261202011000_currency_winner_precheck_distinct_v2.sql and matching backup — identical Git blob SHA: 5006c13622b69bd92598371dbb698de168965674; applied successfully.
- [x] 20261202012000_currency_winner_precheck_no_overlap_v3.sql and matching backup — identical Git blob SHA: 34ef03e249c28207ae37a0f4c919db9e71f2ca1c; applied successfully.
- [x] 20261202013000_currency_winner_precheck_accumulate_v4.sql and matching backup — identical Git blob SHA: a2f44bd39a98b6f936b1c9c55403f1488e257c75; applied successfully.
- [x] Added ticket_winners.prize_currency, prize_amount_atomic, and rate_bdt_per_usdt_snapshot; replaced the tier/rank unique index with a currency-aware expression index while preserving the global one-winner-per-profile unique index.
- [x] Added winner_credit and ticket_winner to the existing wallet ledger allowed values without changing any existing ledger rows.
- [x] Added winner_admin_pick_random_currency_v1 and precheck RPC versions v1–v4. The final Edge Function uses precheck v4 and currency-aware random payout v1. All new RPCs are service-role-only; anon/authenticated EXECUTE is revoked.

### Currency and payout rules now implemented
- [x] BDT tickets are selected only for BDT winners and credit only the BDT wallet.
- [x] USDT tickets are selected only for USDT winners and credit only the USDT wallet.
- [x] BDT-configured Draw prize amounts are converted to USDT using the rate snapshot stored on the specific winning ticket's purchase; current Admin rate changes do not change old ticket prizes.
- [x] Wallet balance update, Winner row, wallet ledger credit, and Admin audit row occur in one database transaction. Unique wallet-ledger idempotency key is winner:<winner_id>.
- [x] Legacy/manual winners without a linked purchase remain untagged and are not automatically credited or converted.
- [x] Existing global lifetime one-winner-per-profile rule remains active across both currencies.
- [x] Admin Draw Management now provides separate BDT and USDT eligibility checks and selection actions. The Draw remains eligible for the second currency pool after the first pool has been processed.
- [x] Admin Winner History and public Winner Results display the actual payout currency and amount; Ticket Chart explains purchase-time USDT conversion.

### Deployment and verification
- [x] winner-management Edge Function deployed ACTIVE version 23; verify_jwt=false retained because the handler performs explicit Bearer token and Admin-role verification.
- [x] Read-only BDT and USDT prechecks succeeded against existing closed Draw GULSHAN MEGA I; both correctly reported insufficient eligible profiles, so no winner selection was attempted.
- [x] Rollback-only payout-path test invoked the new BDT and USDT winner RPCs against that underfilled closed Draw; both correctly rejected the incomplete pools with not_enough_eligible_tickets_for_currency_pool. The transaction rollback left Winner rows and winner_credit ledger entries unchanged.
- [x] Confirmed 0 winner-credit ledger entries and 0 currency-tagged live winners immediately after implementation; no wallet or winner data was changed during testing.
- [x] Confirmed all protected existing function definition hashes remain unchanged: ticket_purchase_create_v2 = f13f547fa918ad31ff05fe45858ddcb5; winner_admin_pick_random_v4 = c6e68ca001c2cd980ce811bd71cf2b60; winner_admin_create_manual_v6 = ab399cf36953e58c36d0cedfb51291fa; currency_admin_create_draw_v3 = d8e4e2d738a0023fe9581dd4f98ca4c2; currency_admin_update_draw_v4 = be41dd69b7499f3497714f56f126ad6b.
- [ ] GitHub Pages static build and authenticated Admin browser tests remain pending; no successful workflow status was returned for the latest commit.

### Critical compatibility notes
- Manual tickets without a linked purchase have no authoritative purchase currency; they must not be silently assigned to BDT or USDT eligibility.
- Existing historical/manual Winner records must retain their current values and must not receive a guessed currency or automatic wallet credit.
- Existing Draw prize rows are BDT-only legacy configuration. They must remain intact; currency-aware configuration must be stored separately or in new additive structures.
- Any new winner payout must be atomic, currency-specific, auditable, and protected against duplicate execution by unique/idempotency constraints.
- No existing financial or winner SQL function may be replaced, altered, dropped, or renamed.


## Service Gov Fee — One-time withdrawal eligibility gate
- [x] Additive SQL migration and matching SQL backup; verified identical before apply.
- [x] Create isolated Service Gov Fee Edge Function; existing financial and other Edge Functions remain unchanged.
- [x] Add private proof storage bucket, six fee payment records per user, terms acceptance, and database-level withdrawal guard.
- [x] Add user Terms & Conditions and separate Service Gov Fee payment pages.
- [x] Add Admin settings and payment review page, including threshold, six fee percentages, and Bank / bKash 1–3 destinations.
- [x] Gate withdrawal UI using combined available BDT + (available USDT × current Admin exchange rate).
- [ ] Run TypeScript / Next.js production build and resolve any build errors.
- [ ] Run safe end-to-end tests with a test account and non-payment test submissions; verify Admin approval and the one-time completion gate.
- [ ] Verify GitHub Pages deployment and live routes after separate deployment approval.


## 2026-12-02 — Service Gov Fee Withdrawal Reservation Guard v2

### Root cause and correction
- [x] Confirmed the original Service Gov Fee request trigger ran after the existing financial RPC had already reduced wallet available balance and increased reserved balance.
- [x] Added a separate BEFORE UPDATE guard on wallet_accounts so the combined BDT + USDT available balance is checked before withdrawal funds are reserved.
- [x] Guard uses the active Admin USDT/BDT rate, the configured atomic BDT threshold, and requires all six distinct fee payments to be approved.
- [x] Added a per-user transaction advisory lock to serialize BDT/USDT reservation checks.
- [x] Retained the existing BEFORE INSERT withdrawal_requests guard as defense in depth for direct request insertion.
- [x] Existing financial_create_withdrawal, financial_create_bank_withdrawal, financial_review_withdrawal, and financial_admin_update_withdrawal_method definitions remain unchanged; verified current MD5 fingerprints match the recorded baseline.
- [x] No wallet balance, withdrawal request, payment record, or customer financial row was changed by verification.

### Migration and backup
- [x] Added migration and exact SQL backup: 20261202213000_service_gov_fee_reservation_guard_v2.sql.
- [x] Fetched both GitHub files back before execution; byte-for-byte identical, Git blob SHA c9503654a0ddad2cf964c46d2e3e84a5958dfc31.
- [x] Applied migration to Supabase project vdmvgafybznsdyfartfo.

### Verification
- [x] New wallet reservation trigger exists and is enabled; existing withdrawal request triggers remain enabled.
- [x] Temporary-table-only SQL test: BDT and USDT reservations at/above threshold were blocked with fewer than six approved fees.
- [x] Temporary-table-only SQL test: a below-threshold reservation was allowed.
- [x] Existing financial RPC fingerprints match baseline:
  - financial_admin_update_withdrawal_method: 16a6bb226edf08b4782a904d4735cad6
  - financial_create_bank_withdrawal: a0b5fafbcc589e8ffd2bc3717fe1ad8b
  - financial_create_withdrawal: af9be81ee5486922d361dbe9b152326b
  - financial_review_withdrawal: 2683e0885024eb107fa363290f1f6a20
- [ ] Live authenticated withdrawal test with a dedicated test account and no real payout remains pending; current production query found no account at/above the threshold with fewer than six approved fees, so no customer financial operation was used for testing.

## 2026-12-02 — Service Gov Fee Payment Flow Repair

- [x] Withdrawal confirmation now redirects to `/Trams-condition/` when the database returns `service_gov_fee_payment_required`; the database guard remains enforced.
- [x] Terms acceptance continues to `/Client/ServiceGovfee/` through the existing terms-version acceptance action.
- [x] Added a required Transaction ID (Trx) field to each individual fee payment form; payment proof remains required.
- [x] Added `transaction_reference` to `service_gov_fee_payments` through an additive migration; no existing SQL function or Financial Edge Function was modified.
- [x] Saved matching SQL migration and backup, fetched both back, and verified byte-for-byte identity before applying.
- [x] Updated the isolated `service-gov-fee` Edge Function to validate and save the transaction reference; deployed ACTIVE version 2 with `verify_jwt=false` retained.
- [x] Admin Service Gov Fee review now displays the submitted Transaction ID alongside payment method, amount, status, and proof link.
- [ ] Run Next.js production build and verify the live GitHub Pages redirect → terms → fee submission flow.
- [ ] Run authenticated test-account payment submission and Admin review; do not use a real withdrawal or payout as a test.


## 2026-12-03 — Service Gov Fee Currency Display & Payment Method Controls

### Confirmed behavior
- [x] Fee percentages continue to apply to the combined available BDT + (available USDT × current Admin rate) balance.
- [x] The global Header currency selector controls the currency shown for every individual fee and the total payable amount; no duplicate wallet summary is shown on the Service Gov Fee page.
- [x] Selecting BDT displays each fee and total in BDT; selecting USDT converts the same BDT-calculated fee values using the active Admin rate and displays them in USDT.
- [x] Payment submission records the selected currency and payable atomic amount alongside the original BDT calculation snapshot.
- [x] User sees Bank / bKash 1 / bKash 2 / bKash 3 as separate selectable methods; only the selected method's destination is expanded.
- [x] Admin can independently enable or hide/disable each method; disabled methods are hidden from users and rejected server-side if a stale client attempts submission.
- [x] Existing six fee percentages, terms acceptance, individual payment review, withdrawal guard, and Financial Edge Function are preserved.

### Database changes
- [x] Added payment_method_controls JSONB to service_gov_fee_settings via additive migration 20261203001000_service_gov_fee_method_controls_v1.sql; matching backup saved first and verified byte-for-byte (Git blob SHA 184a75d4495f77dfd8ab0c6719bc9fcc52a88649).
- [x] Added payment_currency and payment_amount_atomic to service_gov_fee_payments via additive migration 20261203002000_service_gov_fee_payment_currency_v1.sql; matching backup saved first and verified byte-for-byte (Git blob SHA 9cced4b1b6a5c9494e5db97489c7a877c97380cf).
- [x] Both migrations applied successfully. Existing rows remain preserved; legacy payment rows default to BDT currency and retain the original BDT fee amount.

### Edge Function and UI
- [x] Updated only the isolated service-gov-fee Edge Function; deployed ACTIVE version 3 with verify_jwt=false retained and explicit bearer-token validation retained.
- [x] Updated Service Gov Fee customer page, Admin configuration/review page, and their separate CSS files.
- [ ] GitHub Pages production build/deployment and authenticated browser checks remain pending.
- [ ] Test BDT/USDT selector switching, exact conversion display, each payment-method visibility toggle, selected destination display, and test-account payment submission/Admin review.
- [ ] No real fee payment, withdrawal, payout, or wallet mutation was performed as part of this update.


## 2026-12-03 — USDT Retirement & Test Data Cleanup (User-approved; staged)

### Scope and safety requirements
- [ ] Remove USDT as an available product/payment currency from the website and Supabase while preserving all BDT flows.
- [ ] Delete only the user-confirmed test USDT data; do not delete or rewrite BDT customer records.
- [ ] Preserve historical schema columns and shared SQL functions unless a separate dependency review proves removal is safe and necessary.
- [ ] Do not drop shared Edge Functions. Retain their BDT actions and remove/reject USDT-only paths.
- [ ] Do not create a new Git branch. Work on `main`.
- [ ] Keep this work staged; no destructive SQL or production deployment until the exact code diff, SQL backup, and dependency map have been reviewed.

### Baseline captured before changes
- [x] Confirmed repository default branch is `main`; repository permission includes push.
- [x] Read current `ROADMAP.md` and existing migration history.
- [x] Confirmed Supabase migration history currently ends at `20261202160524` (`service_gov_fee_payment_currency_v1`).
- [x] Confirmed active shared Edge Functions: `financial` v15, `currency-system` v9, `winner-management` v23, `service-gov-fee` v3.
- [x] Confirmed currency-dependent frontend files: CurrencyProvider, CurrencySelector, SiteShell, financialApi, currencyApi, Deposit, Withdrawal, Ticket Purchase, Ticket Chart, My Tickets, Admin App Settings, Deposit Management, Withdrawal Management, and Service Gov Fee customer/Admin pages.
- [x] Confirmed currency-related DB columns are shared with BDT and historical records; do not drop these columns as part of USDT retirement.
- [x] Foreign-key review found ticket child tables referencing ticket_purchases with RESTRICT; cleanup must delete test purchase children in dependency order and must not delete parent draw/rate rows blindly.
- [x] Captured exact test-row identities and child references before writing cleanup SQL.
- [ ] Capture baseline definitions/signatures/fingerprints for protected BDT financial RPCs, triggers, and relevant Edge Functions before implementation.

### Implementation order
1. [ ] Complete read-only dependency and test-row identity audit.
2. [ ] Prepare a narrowly scoped SQL cleanup/retirement migration only if needed; include explicit USDT-only predicates and transaction safety.
3. [ ] Save the exact SQL in `supabase/sql-backups/` before execution; fetch backup and migration back from GitHub and verify byte-for-byte equality / matching blob SHA.
4. [ ] Remove the global currency selector and all customer-facing USDT deposit/withdrawal/ticket/service-fee paths; retain BDT behavior.
5. [ ] Remove Admin USDT configuration and rate-edit actions; retain existing historical rate snapshots needed by old records.
6. [ ] Update shared Edge Functions so new USDT actions are rejected while all BDT actions and authorization checks remain intact.
7. [ ] Disable/remove the USDT BEP20 payment method and delete only confirmed test USDT rows after child-reference checks.
8. [ ] Verify BDT payment methods, wallet reads, ticket purchases, draw/winner workflows, Service Gov Fee, admin controls, and protected SQL function fingerprints.
9. [ ] Run static/type/build checks; deploy only after checks pass and report GitHub Pages deployment separately.

### Change log
- 2026-12-03: User authorized USDT removal and deletion of test USDT data, with explicit requirement to preserve other functions and ensure roadmap/backups. Initial baseline/dependency audit is in progress. No application files, database rows, migrations, Edge Functions, commits, or deployments have been changed by this work yet.


### 2026-12-02 — Confirmed Test USDT Data Cleanup
- [x] User explicitly confirmed the 100 USDT approved deposit and 99.677420 USDT available wallet balance were test data and authorized deletion.
- [x] Added SQL backup first: `supabase/sql-backups/20261202030000_usdt_test_data_cleanup_v1.sql`.
- [x] Added matching migration: `supabase/migrations/20261202030000_usdt_test_data_cleanup_v1.sql`.
- [x] Fetched both files from GitHub and verified byte-for-byte equality; identical Git blob SHA: `c2ce8cd650f60a543d7826ac3f0516a28a46f4e2`.
- [x] Applied migration `usdt_test_data_cleanup_v1` successfully to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Archived 55 exact test-data rows in restricted schema `usdt_retirement_archive`, table `test_data_20261202`, before deletion.
- [x] Deleted 2 USDT wallet rows, 1 deposit, 1 deposit ledger row, 2 ticket purchases, 2 ticket issues, 22 ticket purchase numbers, 22 ticket registry rows, 2 ticket purchase ledger rows, and the USDT BEP20 payment method.
- [x] Verified zero remaining operational USDT rows in wallet_accounts, wallet_ledger, deposit_requests, withdrawal_requests, ticket_purchases, ticket_purchase_ledger, ticket_issues for the deleted purchases, ticket_purchase_numbers for the deleted purchases, ticket_registry for the deleted purchases, and financial_payment_methods.
- [x] Preserved BDT rows, shared draw, profiles, currency_rate_history and currency_rate_settings, historical schema columns, and shared SQL functions.
- [ ] Remove USDT UI and actions from the website and Admin Panel.
- [ ] Update shared Edge Functions to reject new USDT actions while preserving BDT.
- [ ] Add database-level safeguards against new USDT records if dependency analysis confirms safe enforcement.
- [ ] Run source-level checks, production build, BDT regression tests, and verify GitHub Pages deployment.
- [ ] Do not mark USDT retirement complete until all above checks pass.

## 2026-12-02 — USDT retirement implementation

- [x] Snapshot the live Edge Function source before changing production behavior: `supabase/function-backups/20261202_*.json` (financial v15, currency-system v9, winner-management v23, service-gov-fee v3).
- [x] Deploy BDT-only guards to the live `financial` Edge Function (v18): new deposits, withdrawals, payment-method configuration, wallet response and payment-method lists are BDT-only; shared BDT flows are retained.
- [x] Deploy BDT-only ticket purchase guard to `currency-system` (v10); retain rate history and ticket purchase history endpoints; reject future USDT rate writes.
- [x] Deploy BDT-only random-winner precheck and pick guards to `winner-management` (v25).
- [x] Deploy BDT-only balance calculation and payment validation to `service-gov-fee` (v4); retain the existing BDT payment methods.
- [x] Sync deployed Edge Function source into `supabase/functions/` in the repository.
- [x] Make the user currency selector and wallet header BDT-only.
- [x] Remove USDT mode from Deposit and Withdrawal screens; keep the existing BDT methods and Bank withdrawal option.
- [x] Remove the Admin USDT deposit configuration shortcut; retain BDT payment configuration.
- [x] Remove Admin manual exchange-rate editing; preserve historical rate audit records.
- [x] Make ticket purchase/chart and Draw Management winner selection BDT-only; preserve old purchase currency snapshots and winner history.
- [x] Verify GitHub Actions static build and GitHub Pages deployment (run 46929884788 completed successfully on `main`, build + deploy jobs both succeeded).
- [ ] Run authenticated live BDT regression checks for wallet balance, deposit submission, withdrawal submission, ticket purchase, winner precheck and Service Gov Fee status. These require a signed-in test session; no live payment or wallet debit was simulated.
- [x] Verify the deployed Edge Function source contains BDT-only guards for financial actions, ticket purchases, winner selection and Service Gov Fee; confirm all four functions are ACTIVE. Runtime requests still require an authenticated test session.
- [x] Verify BDT payment-method state remained unchanged: bKash/Nagad/Rocket deposit + withdrawal enabled; Bank Transfer deposit disabled and withdrawal enabled.
- [x] Verify database retirement state: zero USDT payment methods, deposit requests, withdrawal requests and ticket purchases; four historical rate rows retained; 55 cleanup rows archived.
- [ ] Review any remaining visible USDT references; historical audit/history labels may remain by design.
- [ ] Do not mark USDT retirement fully complete until authenticated live BDT regression checks pass.

Safety notes: No existing SQL function was replaced or dropped. The shared method-control RPC was not called by the new bulk controls; the Edge Function now applies controls only to BDT rows. The previous test-data cleanup archive and migration remain intact. Historical rate records, historical ticket currency fields and shared BDT database functions are retained. One zero-balance USDT wallet row remains in the database and was deliberately left untouched because it was outside the specifically authorized test-data set.


## 2026-12-02 — Registration Profile/Auth Link Repair

### Root cause
- [x] Confirmed the existing ticket purchase triggers resolve the customer profile using `profiles.auth_user_id = ticket_purchases.user_id`.
- [x] Confirmed the Auth registration Edge Function inserted `profiles.id`, `full_name`, and `mobile`, but omitted `auth_user_id`.
- [x] Confirmed the reported registered profile had the same UUID as its Auth user in `profiles.id`, but `auth_user_id` was NULL.
- [x] Confirmed 135 manual profiles have no Auth user link and must remain unlinked; no bulk update of manual profiles was performed.

### Database repair
- [x] Saved SQL backup first: `supabase/sql-backups/20261202173000_link_registered_profiles_to_auth_users_v1.sql`.
- [x] Saved matching migration: `supabase/migrations/20261202173000_link_registered_profiles_to_auth_users_v1.sql`.
- [x] Fetched both files and verified identical Git blob SHA: `4ee66b3fb4dc6063949cd07844bb73cfc186fcd7`.
- [x] Applied migration `link_registered_profiles_to_auth_users_v1`; it only linked registered profiles whose `id` exactly matches an existing `auth.users.id`, with a precondition requiring exactly one affected row.
- [x] Verified the reported account now has `auth_user_id = id`; all 4 registered profiles are linked and 135 manual profiles remain unlinked.

### Registration function
- [x] Saved the pre-change live Auth Edge Function v14 source to `supabase/function-backups/20261202_auth_v14.json`.
- [x] Updated `supabase/functions/auth/index.ts` so new registration inserts set both `id` and `auth_user_id` to the newly created Auth user UUID.
- [x] Deployed Auth Edge Function v15; retained `verify_jwt=false` because the function validates bearer tokens itself and registration uses Turnstile.
- [x] No existing ticket SQL functions or triggers were changed.
- [ ] Still required: create a fresh dedicated test account and complete a real authenticated BDT ticket purchase to verify the full registration → profile link → ticket purchase flow. Do not use a production customer balance or real payment as a test.
- [ ] Confirm the next GitHub Actions static build and Pages deployment after the source/roadmap commits.

Safety: Only the single registered Auth profile with a matching Auth UUID was repaired. Manual/admin-created profiles, existing ticket history, wallet rows, and existing SQL function definitions were left unchanged.


## 2026-12-02 — Ticket purchase wallet refresh and sold-number visibility

- [x] Confirmed the current purchase rule: exactly 11 numbers per ticket, all distinct within that purchase; the live draw configuration supplies the permitted number range (the current frontend uses 1–72).
- [x] Confirmed the database rejects repeated numbers within one ticket and uses the draw/number unique constraint to prevent the same number being sold twice in the same draw.
- [x] Saved pre-change frontend backups:
  - `backups/frontend/20261202-ticket-purchase-wallet-refresh/SiteShell.tsx`
  - `backups/frontend/20261202-ticket-purchase-wallet-refresh/TicketPurchasePage.tsx`
  - `backups/frontend/20261202-ticket-purchase-wallet-refresh/TicketPurchasePage.css`
- [x] Updated `components/SiteShell.tsx` to refresh the header wallet balance when a confirmed ticket purchase dispatches the wallet-refresh event; existing focus, visibility and periodic refresh behavior remains.
- [x] Updated `app/Ticket/Purchase/page.tsx` to request the latest wallet balance after successful purchase, refresh sold numbers, show the sold count, and expose accessible sold/available/selected labels.
- [x] Updated `app/Ticket/Purchase/page.css` to improve sold-number contrast and make unavailable numbers easier to recognize.
- [ ] Verify GitHub Actions production build and GitHub Pages deployment for these commits.
- [ ] Run a signed-in purchase regression test with a safe test account; do not simulate or debit a production customer's wallet.
- [ ] Verify header balance changes after a successful purchase and the purchased numbers immediately become visibly sold/disabled.

Safety: No SQL was changed or executed. No Edge Function, SQL function, database constraint, or unrelated repository was modified. The existing 11-number purchase rule was retained.


## 2026-12-02 — Ticket Capacity & Reusable Draw Numbers (Backup and migration prepared; NOT applied)

### Read-only baseline
- [x] Confirmed live draw configuration currently uses numbers 1–72 and 11 unique numbers per ticket.
- [x] Confirmed `ticket_purchase_numbers.ticket_purchase_draw_number_unique` prevents the same number being used by separate tickets in one draw.
- [x] Confirmed `ticket_registry.ticket_registry_draw_number_unique` independently prevents repeated ticket numbers in one draw.
- [x] Confirmed `ticket_purchase_number_once` enforces no duplicate number within one purchase; this constraint is retained.
- [x] Confirmed `ticket_issue_after_purchase_number` creates the ticket issue after all 11 number rows exist; existing trigger function is retained.
- [x] Audited current draws: the highest observed ticket count is 3, so the proposed default limit of 5,000 is above existing sales.
- [x] Captured live `currency-system` Edge Function v11 and the current repository purchase/chart frontend files for baseline review.

### Backup and migration preparation
- [x] Saved pre-change SQL function and unique-constraint restoration backup: `supabase/sql-backups/20261202230000_ticket_capacity_reusable_numbers_backup.sql`.
- [x] Saved exact live Edge Function v11 snapshot: `supabase/function-backups/20261202_currency-system_v11_ticket_capacity.json`.
- [x] Prepared additive migration: `supabase/migrations/20261202230000_ticket_capacity_reusable_numbers_v1.sql`.
- [ ] Fetch all three files back from GitHub and verify content/blob identity.
- [ ] Review migration SQL, especially advisory-lock concurrency behavior and admin authorization, before applying.
- [ ] Update the currency-system Edge Function with admin limit update/history actions and unique sold-number reporting.
- [ ] Update Ticket Purchase UI so repeated draw numbers are selectable and show ticket count/remaining capacity, rather than marking each number globally sold.
- [ ] Update Admin Draw Management UI to show/edit ticket limit and change history.
- [ ] Run production build and safe concurrency tests.
- [ ] Apply migration only after separate final review/approval; no SQL has been executed for this feature.

### Safety
- No existing SQL function, trigger, wallet balance, ticket purchase, ticket row, draw, Edge Function deployment, or customer data was changed by this preparation.
- Existing 11-number-per-ticket validation and within-ticket duplicate protection remain unchanged.
- The two draw-wide uniqueness constraints are only scheduled for removal in the unapplied migration; their restoration SQL is preserved in the backup.

## 2026-12-02 — Ticket Capacity & Reusable Draw Numbers (Production migration and Edge Function activated)

### Backups completed
- [x] Saved pre-change Ticket Purchase page and CSS under `backups/frontend/20261202-ticket-capacity-reusable-numbers/`.
- [x] Saved pre-change Admin Draw Management page and CSS under the same backup folder.
- [x] Confirmed the pre-change `currency-system` source matches the previously captured live v11 backup; no live Edge Function has been replaced.

### Repository implementation
- [x] Updated `supabase/functions/currency-system/index.ts` with admin-only Ticket Limit update/history actions.
- [x] Draw list responses now include `ticket_limit`, `tickets_sold`, and `tickets_remaining`; sold count is based on `ticket_purchases`, not the 11 number rows.
- [x] Ticket Purchase UI no longer disables numbers already used by another ticket; it still requires exactly 11 distinct numbers within each ticket.
- [x] Ticket Purchase UI displays sold-ticket count and remaining draw capacity and blocks checkout only when the draw capacity is exhausted.
- [x] Admin Draw Management UI displays sold/remaining/limit, allows admin limit changes, and shows who/when/old/new limit history.
- [ ] Run static/type checks and Next.js production build (not verified in this environment).
- [x] Apply the separately backed-up SQL migration `20261202230000_ticket_capacity_reusable_numbers_v1.sql` after final review and explicit approval.
- [x] Deploy the updated `currency-system` Edge Function after the migration is applied.
- [ ] Verify GitHub Pages build/deployment and run authenticated test-account ticket purchase tests, including reuse of a number across two different tickets and rejection of a duplicate within one ticket.
- [ ] Verify the concurrent purchase guard never allows tickets_sold to exceed ticket_limit.

### Production activation and verification (2026-12-03)
- [x] Applied migration `ticket_capacity_reusable_numbers_v1` to Supabase project `vdmvgafybznsdyfartfo`.
- [x] Verified `ticket_draws.ticket_limit` exists; both per-draw number uniqueness constraints are absent; per-ticket `ticket_purchase_number_once` remains; capacity trigger, history table, and admin RPC exist.
- [x] Applied privilege hardening for `ticket_draw_enforce_purchase_limit()`; direct EXECUTE is false for `anon` and `authenticated`, true for `service_role`.
- [x] Deployed `currency-system` Edge Function v12 (ACTIVE).
- [x] Read-only capacity audit: every existing draw has a 5,000 limit; observed sold counts 0–3; remaining capacity computed correctly.
- [x] Security advisor no longer reports the new capacity trigger function as publicly executable. Existing unrelated RLS-without-policy and SECURITY DEFINER warnings remain for pre-existing tables/functions.
- [ ] GitHub Pages build/deployment and authenticated real-ticket purchase test still need external verification. No live test purchase was made because it would charge a real wallet.
- [ ] Verify two different purchases can reuse a number and a duplicate inside one ticket is rejected, using a controlled test account/draw after frontend deployment.

### Activation boundary
- Repository changes, source backups, and roadmap are committed on `main`.
- The capacity migration and privilege-hardening migration are applied.
- The live `currency-system` Edge Function is ACTIVE at v12.
- No live customer ticket, wallet, draw, or purchase record was changed during this work.


## 2026-12-06 — Game Lobby Banner URL validation fix
- [x] Diagnosed `URL` identifier shadowing the JavaScript built-in `URL` constructor inside the Game Lobby Edge Function.
- [x] Saved the pre-change live Function v1 source at `backups/edge-functions/game-lobby/index.v1-before-url-constructor-fix.ts`.
- [x] Renamed the environment URL variable to `SUPABASE_PROJECT_URL`; kept the existing URL validation and database upsert logic unchanged.
- [x] Updated only `supabase/functions/game-lobby/index.ts` in the repository.
- [x] Deployed only the `game-lobby` Edge Function (version 2); verified it is ACTIVE and the built-in `new URL(raw)` validator is no longer shadowed.
- [ ] User-side confirmation: save the banner in Admin Panel and refresh to verify the persisted banner.
- Scope: no SQL, tables, policies, lottery functions, wallet/payment logic, or frontend files changed.


## Game Lobby multi-banner and landing page update (2026-12-06)

### Safety boundary
- [x] User explicitly confirmed that existing functions must not be changed.
- [x] Created pre-change backups for the landing page, home CSS, Game Lobby API helper, Game Lobby Admin page and CSS, Game Lobby Edge Function, and ROADMAP under `backups/game-lobby-multi-banner/`.
- [x] Changes are isolated to the Game Lobby UI/API/Edge Function and one new table. No lottery, wallet, deposit, withdrawal, ticket, or winner functions are in scope.
- [x] Existing `game_lobby_settings.banner_url` remains for backward compatibility; the old `admin.banner.update` action remains supported.
- [x] Added a separate `game_lobby_banners` table migration and matching SQL backup. The existing banner is copied as the first banner during migration.
- [ ] Migration 027 is prepared but NOT applied. Do not deploy the updated Game Lobby Edge Function or homepage until the user separately confirms SQL application.
- [ ] After migration approval: apply migration 027, verify table/RLS/grants and preserved legacy banner, deploy only `game-lobby`, then verify admin add/edit/hide/delete/order and public carousel.
- [ ] Run GitHub Pages build/deployment verification after the database and function are ready.


## 2026-12-06 — Game Lobby free-size thumbnails and per-card destination URLs

### Backups and database
- [x] Created pre-change backups for Game Lobby API types, homepage, home CSS, Admin Game Lobby page/CSS, Game Lobby Edge Function, and ROADMAP under `backups/game-lobby-thumbnail-url/20261206/`.
- [x] Confirmed `game_lobby_games` did not previously have a `click_url` column.
- [x] Saved migration 028 and its matching SQL backup before applying; fetched both from GitHub and verified identical Git blob SHA `91040d74c12e12a6ec7a34234d21e7ad7b7893ae`.
- [x] Applied additive migration `game_lobby_thumbnail_click_url_v1`; it adds only nullable `game_lobby_games.click_url`. Verified the column exists and is nullable.

### Implementation
- [x] Added optional `click_url` to Game Lobby game API type and public/admin Edge Function reads.
- [x] Added Admin Panel field to set/edit a destination URL per game card; empty URL remains allowed.
- [x] Added server-side validation: allow HTTPS URLs or same-site paths beginning with one slash; reject protocol-relative paths, traversal sequences, and backslashes.
- [x] Landing Page game cards navigate to their configured URL; cards with no URL remain non-clickable.
- [x] Removed forced thumbnail aspect ratio/height and changed images to natural-width, auto-height rendering so each image keeps its own aspect ratio.
- [x] Deployed only the `game-lobby` Edge Function; latest version 5 is ACTIVE.
- [ ] Verify GitHub Pages production build/deployment.
- [ ] Admin user test: create/edit a game with an internal path such as `/platform/Ticket/Chart`, and an HTTPS external URL; verify card navigation on mobile.
- [ ] Visual test: confirm portrait and landscape thumbnails render without crop and without forced equal heights.

### Safety
- No existing lottery functions, SQL functions, triggers, wallet, deposit, withdrawal, ticket, draw, or winner logic was changed.
- Migration is additive; existing game rows retain NULL `click_url` and remain visible.


## 2026-12-06 — Uniform Game Lobby thumbnails and selected glow
- [x] Backed up `app/page.tsx` and `app/home.css` before changes.
- [x] Set all Game Lobby thumbnail frames to the same square (1:1) dimensions with softly rounded corners.
- [x] Kept image artwork fully visible inside each uniform frame using `object-fit: contain`; no crop.
- [x] Added selected/tap/focus teal border glow to game thumbnails.
- [ ] Verify GitHub Pages build and mobile visual behavior after deployment.


## 2026-12-06 — Restore compact Game Lobby card dimensions and navy glow
- [x] Backed up current `app/home.css` before the correction.
- [x] Reverted the oversized 1:1 square card frame to the previous compact 1.18:1 card proportion.
- [x] Kept a consistent frame height across all cards at the same responsive width.
- [x] Kept full artwork visible with `object-fit: contain`; no image crop.
- [x] Replaced teal glow with a subtle dark navy/blue border glow on selected, active, and focused cards.
- [ ] Verify production build and mobile appearance after deployment.


## 2026-12-06 — Clean Game Lobby thumbnail CSS and restore portrait cards
- [x] Backed up the conflicting CSS before replacing the accumulated overrides.
- [x] Removed repeated conflicting Game Lobby thumbnail rules from `app/home.css`.
- [x] Restored the previously approved portrait-style card proportions (0.8:1), instead of square or landscape cards.
- [x] Applied one shared card aspect ratio so every card has the same height at the same responsive width.
- [x] Kept image rendering visible with `opacity:1`, `visibility:visible`, and `object-fit:contain`.
- [x] Kept the requested subtle dark navy-blue selection glow.
- [ ] Confirm production build and verify images load on mobile after deployment.
