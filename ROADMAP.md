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
