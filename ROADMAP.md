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
- The corresponding migration and backup files have matching Git blob SHA values.
- Two BEFORE INSERT triggers currently enforce method controls on deposit_requests and withdrawal_requests.
- Existing financial request and wallet SQL functions remain present in the database.
- The financial Edge Function is deployed ACTIVE at version 12.
- The Edge Function's customer method-list actions currently filter only the legacy enabled booleans; they do not account for control mode expiry.
- The legacy admin withdrawal-method update function changes withdrawal_enabled but does not synchronize the new control-mode columns.
- The deposit admin upsert writes enabled booleans but does not synchronize control-mode columns.
- These compatibility gaps mean scheduled expiry and admin edits are not yet fully integrated. Do not treat the feature as production-ready.

## Implementation roadmap

### Phase 1 — Compatibility and safety review
- Capture current definitions and signatures of all financial SQL functions.
- Capture trigger definitions and current payment-method rows.
- Confirm existing wallet, reservation, ledger, review and private bank-detail functions are unchanged.
- Establish regression checks before any code or schema changes.

### Phase 2 — Additive database correction
- Keep existing financial SQL functions unchanged.
- Add only a new, separately named admin-control RPC if a transactional wrapper is required.
- Make scheduled expiry effective based on the control mode and expiry timestamp without requiring a cron job.
- Keep manual disable indefinite until an explicit admin enable action.
- Require a valid future expiry for scheduled disable.
- Keep legacy enabled booleans synchronized through new admin pathways without rewriting old SQL function bodies.
- Save and verify a new numbered SQL backup before applying its migration.

### Phase 3 — Edge Function integration
- Add an admin-only action for method controls, using the authenticated admin identity.
- Add expiry-aware customer method lists for both deposit and withdrawal.
- Expose control mode and expiry in admin method-list responses.
- Preserve all existing financial actions and payload contracts.
- Ensure method configuration edits do not silently clear an active manual or scheduled control.

### Phase 4 — Admin UI integration
- Add global and per-method controls to Deposit Management and Withdrawal Management.
- Support:
  - Enable
  - Manual Disable (remains disabled until an admin enables it)
  - Scheduled Disable (automatically becomes available at the selected expiry)
- Show current status, expiry time, and whether the disable is manual or scheduled.
- Require confirmation for global controls and scheduled expiry selection.
- Keep financial request review actions and wallet logic unchanged.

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

## Current status
- Phases 1 and the initial database portion of Phase 2 are partially complete.
- Migrations 022 and 023 are already applied; their backups are present.
- Compatibility gaps remain open. No claim of production readiness.
- Next safe step: implement and verify additive compatibility corrections, then Edge Function and UI integration.
