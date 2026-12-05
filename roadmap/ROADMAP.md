# Project Roadmap & Work History

> Living project record for the Lotto website. Update this file whenever a task is started, completed, revised, reopened, or blocked.
>
> **Last updated:** 2026-12-05  
> **Repository:** `rasedulinfinix100-afk/platform`  
> **Deployment model:** Next.js static export on GitHub Pages; Supabase Edge Functions for trusted backend operations.

## 1. Project direction

- Lottery-only website for Bangladesh users.
- Premium dark navy/blue interface, teal accents, restrained gold lottery details.
- Comfortable mobile-first sizing; minimal neon.
- English as the default language.
- Frontend UX is built with dummy data first; backend integrations are introduced only when explicitly planned.
- Never commit files or change production services outside the user's approved scope.
- Never execute SQL before saving a reviewed backup.

## 2. Current project status

| Area | Status | Notes |
|---|---|---|
| Frontend foundation and visual direction | In progress | Existing Next.js App Router structure and premium dark UI |
| Login and registration screens | Backend/API verified | Registration HTTP 201; Login HTTP 200; invalid credentials correctly rejected with HTTP 401; production UI test still pending |
| Auth Edge Function | Active | Supabase function `auth`, deployed version 8; OTP-free mobile-to-internal-email mapping |
| Session persistence and restoration | Implemented; browser verification pending | AuthProvider stores/restores session, refreshes tokens, verifies `me`, and handles logout; reload/refresh/logout browser tests remain open |
| Profile table permissions | Fixed; verified | `service_role` has INSERT and SELECT on `public.profiles`; RLS remains enabled |
| Mobile identity mapping | Implemented; verified | `profiles.mobile` is NOT NULL, Bangladesh E.164 format-constrained, and UNIQUE |
| Login end-to-end test | Backend/API verified | Successful login confirmed in Supabase logs; GitHub Pages browser flow remains to be tested |
| Registration end-to-end test | Backend/API verified | Successful registration confirmed after profile permission repair; GitHub Pages browser flow remains to be tested |
| GitHub Pages deployment | Deployed successfully | Latest run `46130419587` on commit `a7ec1dd868f017462cce8eb996914410d966a696`; build and deploy jobs both succeeded. Production auth session tests remain pending. |
| Supabase integration beyond authentication | Not started | Do not connect additional features until planned and approved |

## 3. Work history

Record each meaningful change here. The reason is as important as the change itself: it explains why a file was revisited and prevents repeating old investigations.

### 2026-11-28 — Authentication test and database permission repair

- **Area:** Registration / Supabase database permissions
- **Finding:** Registration requests reached the active `auth` Edge Function, but the function log reported `permission denied for table profiles`.
- **Why this was investigated:** The user requested live Login and Registration testing after the session-management implementation.
- **Root cause verified:** `service_role` had schema USAGE on `public`, but did not have INSERT or SELECT privileges on `public.profiles`.
- **Change:** Granted only INSERT and SELECT on `public.profiles` to `service_role`.
- **Security check:** RLS remains enabled. No privileges were granted to `anon` or `authenticated`.
- **Backup:** Saved before execution in the Supabase SQL notebook named **SQL Backup - profiles service_role permissions**.
- **Verification:** Confirmed `service_role` INSERT=true, SELECT=true, and RLS=true after the change.
- **Result:** Database permission fix verified. Registration still needs a fresh end-to-end retest; Login also needs a valid-account test.
- **Files changed:** No GitHub files changed for this database repair.

### 2026-11-28 — Login, registration, and session-management implementation

- **Area:** Frontend authentication and session lifecycle
- **Change:** Added `components/AuthProvider.tsx` and connected it in `app/layout.tsx`.
- **Change:** Login and registration pages call the Supabase `auth` Edge Function and establish the returned session.
- **Change:** Registration includes Cloudflare Turnstile; phone input uses Bangladesh mobile format.
- **Change:** Menu logout calls the backend logout action before clearing the local session.
- **Why files may be revisited:** The complete flow must be tested on a deployed build, including reload/session restoration, token refresh, logout, invalid credentials, and registration validation.
- **Result:** Code implemented; live end-to-end verification remains pending.

### 2026-11-28 — GitHub Pages build investigation

- **Area:** CI/CD deployment
- **Finding:** The recorded workflow completed with failure; the deploy job was skipped.
- **Build error:** Next.js TypeScript checking attempted to resolve `npm:@supabase/supabase-js@2` from the Deno Edge Function source file.
- **Why this was investigated:** User asked to check deployment status after authentication changes.
- **Next action:** Exclude Deno Edge Function sources from the Next.js TypeScript project check (without changing Edge Function runtime code), then rerun the workflow. This requires explicit approval before editing GitHub files.
- **Result:** Latest recorded changes were not confirmed deployed by that workflow.

### 2026-11-28 — Replace Supabase Phone auth with OTP-free mobile/password identity

- **Area:** Supabase authentication architecture
- **Why this task was done:** Supabase Auth logs showed `Phone logins are disabled`, while enabling Phone provider in Dashboard required Twilio credentials. The user explicitly does not want Twilio, SMS, or OTP costs and approved an alternative.
- **Design:** Keep the user-facing Bangladesh mobile + password experience. The Edge Function derives a stable, non-deliverable internal email (`mobile-<SHA-256>@accounts.lotto.invalid`) from the normalized mobile and uses Supabase Email/Password auth. The user never enters or sees an email. No email is sent; admin-created users are email-confirmed server-side.
- **Database change:** Added `public.profiles.mobile` as NOT NULL, with Bangladesh E.164 format check and UNIQUE constraint. Existing precheck found 0 auth users and 0 profiles, so no existing accounts needed migration.
- **Security:** RLS remains enabled; service_role INSERT/SELECT privileges remain as previously granted. No anon/authenticated table grants added. Turnstile, DB-backed rate limits, password validation, generic login errors, and bearer-token checks remain.
- **Files/services changed:** `supabase/functions/auth/index.ts`, `supabase/functions/auth/README.md`, `public.profiles`, and this roadmap.
- **Why existing files were reopened:** The prior implementation stored the number as a Supabase Auth phone identity, which cannot password-sign-in while Phone provider is disabled. Reusing the existing function keeps session/me/logout contracts and frontend forms unchanged while switching the underlying Auth identifier.
- **SQL backup:** [SQL Backup - mobile identity mapping for password auth](https://supabase.com/dashboard/project/vdmvgafybznsdyfartfo/explorer/notebook/8b1a7bdf-7315-461c-829b-889fe4326276), saved before execution.
- **SQL verification:** Confirmed `profiles.mobile` exists and is NOT NULL; format CHECK and UNIQUE constraints exist; RLS=true; service_role INSERT=true and SELECT=true.
- **Deployment:** Supabase Edge Function `auth` deployed ACTIVE as version 8. GitHub commit: `3b7f4c0a0efe4e24cf1df32c02c8f8486fb9efa2`.
- **Frontend:** No Login/Register/AuthProvider changes were needed because their request/response shape is unchanged.
- **Result:** Backend architecture updated; full registration/login/session test still pending. Supabase Auth Email provider must be enabled. Phone provider and Twilio remain unnecessary.
- **Remaining risks:** Phone ownership is still unverified without OTP; account recovery needs a separate secure design. GitHub Pages workflow issue remains a separate blocker.

### 2026-11-28 — Registration and Login end-to-end verification

- **Area:** Authentication live test
- **Why this test was performed:** User reported that Registration and Login were successful and asked for independent verification.
- **Evidence checked:** Supabase unified logs for Auth Function version 8 and database records.
- **Registration:** Edge Function returned HTTP 201 at 2026-11-28 09:23:41 UTC. Auth audit log recorded `user_signedup` via the internal email provider; subsequent password grant returned HTTP 200.
- **Login:** A later Edge Function request returned HTTP 200 at 09:24:20 UTC; Supabase Auth recorded `login` with password grant and HTTP 200. The function also successfully read the matching profile (HTTP 200).
- **Database verification:** Exactly 1 Auth user, 1 profile, and 1 linked Auth/profile row. The profile mobile field passes the Bangladesh E.164 format check.
- **Additional observed events:** Logout was recorded at 09:23:48 UTC. An invalid-credentials attempt returned HTTP 401 at 09:24:14 UTC, followed by successful login at 09:24:20 UTC; this is expected behavior and confirms invalid credentials are rejected.
- **Result:** Registration and Login are independently verified successful against Supabase Auth Function version 8. This confirms backend/API success, not yet the GitHub Pages production deployment.
- **Files changed:** Only this roadmap entry.
- **Remaining checks:** Session restoration after browser reload, refresh-token renewal, and logout UX from the frontend; published-site tests remain dependent on resolving the separate GitHub Pages build failure.

## 4. Next actions
1. In Supabase Auth Providers, keep Phone provider OFF and verify Email provider is ON; do not configure Twilio or SMS.
2. Retest Registration with a fresh valid Bangladesh mobile number, strong password, and fresh Turnstile challenge.
3. Verify the new Auth user has an internal `.invalid` email identity and the matching `profiles.mobile` record.
4. Test Login, page reload/session restoration, token refresh, and logout.
5. Obtain separate approval to fix the GitHub Pages TypeScript build issue, then rerun deployment.
6. After the frontend deploy succeeds, repeat tests on the published site.

## 5. Required format for every future update

Append a dated entry under **Work history** whenever a meaningful task changes.

Use this structure:

- **Date:**
- **Area / feature:**
- **Files or services changed:**
- **What changed:**
- **Why this task was done:**
- **Why an existing file was reopened or updated (if applicable):**
- **Tests performed and results:**
- **Backup / commit / deployment reference:**
- **Remaining risks or next action:**

## 6. Status definitions

- **Not started:** Work has not begun.
- **In progress:** Work is actively being implemented.
- **Implemented:** Code or configuration exists, but required verification may remain.
- **Verified:** The relevant test passed and evidence is recorded.
- **Blocked:** Work cannot proceed until a dependency or approval is resolved.
- **Reopened:** A previously completed area needed another change; document the reason in Work history.


### 2026-11-28 — GitHub Pages deployment verified; session tests still open

- **Area:** CI/CD deployment and authentication verification status
- **Why this task was done:** User requested completion of the remaining browser-session checks and clarification of the roadmap's completeness.
- **GitHub Actions evidence:** Latest workflow run `46130419587` for commit `a7ec1dd868f017462cce8eb996914410d966a696` completed successfully. Both `build` and `deploy` jobs, including `Build static site` and `Deploy to GitHub Pages`, passed.
- **Deployment result:** GitHub Pages deployment is now verified successful for that commit. This supersedes the earlier recorded build-blocked status.
- **Session code review:** Reviewed `components/AuthProvider.tsx` and active Supabase `auth` Edge Function version 8. Code implements local session persistence/restoration, refresh-token exchange, `me` verification, backend token revocation, and local clearing on logout.
- **Session test results:** Browser reload persistence, real token refresh, and complete logout have NOT yet been demonstrated in an interactive browser session. The previous Supabase logout log alone does not prove browser storage was cleared. Production-site equivalents also remain pending.
- **Why not marked verified:** The assistant cannot inspect the user's actual browser localStorage or operate the user's authenticated browser session in this context. Code review and server logs are not substitutes for these runtime checks.
- **Roadmap audit:** The roadmap records the two confirmed SQL backups and the auth Edge Function architecture/deployment, but it is not yet a complete item-by-item inventory of every SQL object, secret/configuration change, and service operation. The known backups are:
  1. `SQL Backup - profiles service_role permissions` — notebook ID `b92a81c9-600e-40b0-9b02-0c3bfb6875b6`.
  2. `SQL Backup - mobile identity mapping for password auth` — notebook ID `8b1a7bdf-7315-461c-829b-889fe4326276`.
- **Supabase function state:** `auth` is ACTIVE, version 8, `verify_jwt=false`; function source and README are in `supabase/functions/auth/`.
- **Remaining risks / next action:** Run interactive reload, refresh-token, logout and production-site tests; then add exact evidence and timestamps. Perform a separate Supabase SQL/notebook inventory to enumerate every migration, RPC/function, table, policy, grant, secret name (never secret values), and Edge Function deployment in the roadmap.


### 2026-11-28 — Header, menu visibility, and client-side account-page gate

- **Area:** Authentication-aware navigation and account-page access UX
- **Approval:** User explicitly approved updating the Header, Menu, and reviewing backend security.
- **Files changed:**
  - `components/AuthGate.tsx` (new)
  - `components/SiteShell.tsx`
  - `components/MenuDrawer.tsx`
  - `app/Client/Wallets/Deposit/page.tsx`
  - `app/Client/Wallets/Withdrawal/page.tsx`
  - `app/Client/Auth/Transactions/pahe.tsx`
  - `app/m/UserProfiles/page.tsx`
- **What changed:**
  - Header balance is hidden until AuthProvider finishes session restoration and confirms a logged-in user.
  - The currently available balance remains explicitly marked **DEMO** because no wallet-balance table or live balance endpoint exists yet.
  - Guest menu contains only Policies and Support. Guest users do not see Deposit, Withdrawal, Transactions, language controls, or Logout in the drawer.
  - Logged-in users see the full current menu, language control, and Logout.
  - Added a reusable client-side `AuthGate` to the Deposit, Withdrawal, Transactions, and Profile pages. It waits for session restoration and redirects guests to Login.
- **Backend/security review:**
  - Supabase project currently has only `public.profiles` and `public.auth_rate_limits` in the public schema. There is no wallet, deposit, withdrawal, or transaction table and no financial-operation Edge Function/API yet.
  - Existing `auth` Edge Function (version 8) verifies user tokens for `me` and `logout`; profiles RLS policies restrict authenticated reads/updates/inserts to the caller's own profile.
  - The current Deposit and Withdrawal pages explicitly remain demo-only and do not submit real payment or withdrawal requests.
  - Because there is no real wallet/financial backend yet, no SQL or Edge Function authorization change was made. The new page gate is a frontend UX guard, **not a security boundary**: a user can alter browser code or navigate directly. When real wallet/payment/transaction APIs are implemented, every operation must verify the Supabase user token on the server and enforce owner-scoped RLS/authorization; never trust UI visibility or client-supplied user IDs/balances.
- **Database changes / SQL backup:** None. No schema change was needed, so no SQL was executed and no new SQL backup notebook was created.
- **Verification:** Re-fetched all seven changed files from GitHub. Confirmed AuthGate wrapper opening/closing tags match on all four protected pages. Supabase security advisor reviewed: informational finding that `auth_rate_limits` has RLS enabled with no policies (service-role-only table design); warning that leaked-password protection is disabled. GitHub Actions status for the latest commit was not yet available at the time of this entry; deployment/build verification remains pending.
- **Commit trail:** The updates were committed to `main` as separate GitHub commits; latest commit at this checkpoint: `c9a1cf1943b0255696d046b7818592a6b1ec239d`.
- **Remaining actions:** Confirm the GitHub Pages build/deploy for the latest commit; test Guest and Logged-in menu states, session restoration, and logout in a real browser. Implement server-enforced authorization together with actual wallet/transaction backend endpoints before enabling real money operations.


### 2026-11-28 — Live Header/Menu verification and mandatory blocker documentation rule

- **Area:** Authentication-aware Header and Menu; project tracking policy
- **Why this task was done:** User clarified that unfinished work, demo-only behavior, and any reason work must stop or pause must always be recorded in the roadmap.
- **Live-site evidence:** User supplied four screenshots from the published GitHub Pages site. Guest Home shows no balance; Guest Menu shows only Policies and Support. Logged-in Home shows the balance with the explicit `DEMO` label; Logged-in Menu shows Deposit, Withdrawal, Transactions, Policies, Support, Language, and Log out.
- **User-reported runtime tests:** User independently tested Login, Logout, and page refresh and reported that all worked correctly.
- **Verification result:** Header and Menu UX behavior is verified against the supplied production-site screenshots and the user's browser test report. This does not verify real wallet balance, token-expiry refresh under live conditions, or server-side authorization against browser tampering.
- **Wallet status (must remain explicit):** The displayed `৳ 0.00 · DEMO` is placeholder UI only. No Wallet, Deposit, Withdrawal, or Transaction database tables have been created; no live balance source or financial-operation backend exists. Do not describe the displayed amount as real funds.
- **Database / SQL:** No database schema change and no SQL execution occurred in this task.
- **New mandatory roadmap rule:** Whenever work on any file, feature, service, integration, or verification is started, changed, paused, blocked, deferred, or left incomplete for any reason, record that state in `roadmap/ROADMAP.md`. The entry must identify the affected file(s)/area, what is complete, what remains incomplete, the exact reason work stopped or is blocked, any dependency/approval needed, and the next action. Do not leave partially completed work or known limitations undocumented. Update the roadmap again when the work resumes or is completed.
- **Files changed:** Only `roadmap/ROADMAP.md`.
- **Next action:** Continue in small approved stages. Keep wallet-related screens clearly marked as demo until a future, separately planned backend/database implementation is approved.


### 2026-11-28 — Remaining authentication verification review

- **Area:** Login, Registration, session restoration, token refresh, and recovery readiness
- **Why this task was done:** User explicitly asked to complete the remaining authentication tests.
- **Files/services reviewed (read-only):**
  - `components/AuthProvider.tsx`
  - `app/Client/Auth/Login/page.tsx`
  - `app/Client/Auth/Register/page.tsx`  - Supabase Edge Function `auth`, active version 8
- **Code review findings:**
  - Login uses the published Supabase Auth Edge Function and establishes a returned access/refresh-token session.
  - Registration requires Cloudflare Turnstile, validates matching passwords, calls the Edge Function, and establishes the returned session.
  - Session restoration checks expiry, refreshes near-expiry tokens, calls backend `me`, and schedules future refresh.
  - The auth Edge Function is ACTIVE version 8 and supports `register`, `login`, `me`, and `logout`. No password-reset/recovery action is implemented in this function.
- **Log evidence reviewed:** Supabase Auth logs contain successful password-grant Login events and a successful logout event. Recent Edge Function requests include successful authenticated `me` calls. Prior logs also show invalid credentials rejected. These logs prove backend requests occurred, but some referers are `http://localhost:3000`; they do not independently prove a fresh end-to-end Registration from the current GitHub Pages production URL.
- **Token refresh test:** Not conclusively verified. The available logs reviewed did not provide a clear refresh-token grant event correlated to the current published browser session. The assistant cannot read the user's browser storage/session token or force the user's live browser session to expire without user participation. Do not mark automatic refresh as runtime-verified yet.
- **Fresh Production Registration test:** Still pending. A genuine test requires the user to submit the published Registration form with a fresh unused Bangladesh mobile number, password, and live Turnstile challenge. Do not create a new account or consume a phone number without the user's participation.
- **Password recovery:** Not implemented; this is a missing feature/design task, not a failed test. Because the account uses a non-deliverable internal `.invalid` email identity and no OTP/SMS, recovery needs a separately approved identity-verification design before implementation.
- **Database / SQL:** No database changes and no SQL executed. No SQL backup was required.
- **Files changed:** Only this roadmap entry.
- **Status:** Existing Login/Registration and session code reviewed; user-reported Login, Logout, and page-refresh tests remain accepted. Backend Login/invalid-password evidence exists. Automatic token refresh runtime test and fresh production Registration remain **Blocked pending user-assisted browser steps**. Password recovery remains **Not started**.
- **Next steps:** (1) User performs one fresh Registration on the published site using a new mobile number and completes Turnstile; (2) keep the existing authenticated browser session open until its access token is near expiry and confirm it remains authenticated after automatic refresh, or share a screenshot of the logged-in state after the token lifetime; (3) plan a secure password-recovery method separately. Do not ask for passwords or session tokens.


#### Follow-up verification — fresh Registration completed

- **User action:** User confirmed creating a new account on 2026-11-28.
- **Supabase Auth audit:** A new `user_signedup` event was recorded at `2026-11-28T10:06:58Z` with the email auth provider (the app's internal mobile-derived identity mapping).
- **Backend sequence:** Auth Admin user creation returned HTTP 200; profile insert returned HTTP 201; password token grant returned HTTP 200. Rate-limit RPC returned HTTP 200.
- **Result:** Fresh account creation and profile creation are **verified successful** from Supabase production logs. No phone number, email identity, or user ID is copied into this roadmap.
- **Token refresh:** Still pending. The newly created account's browser session should remain signed in and the user should keep the site tab open until the access-token refresh window; do not log out or clear site data before the next check.

### 2026-11-28 — Automatic token-refresh verification deferred

- **Area:** Supabase Auth session lifecycle / automatic refresh-token renewal
- **Why this task was deferred:** User explicitly requested recording this item for later and confirmed that spending time on the runtime test now is unnecessary.
- **Read-only review completed:** Reviewed `components/AuthProvider.tsx`, Login/Register pages, and active Supabase `auth` Edge Function version 8. The frontend code implements refresh-token exchange, updates the stored session, schedules renewal, and verifies the session through `me`.
- **Log review:** The recent Supabase logs reviewed contained successful password-grant and authenticated `me` requests, but no `grant_type=refresh_token` request. Therefore, automatic token refresh is implemented in code but **not yet runtime-verified**.
- **Decision:** Defer the interactive token-refresh test. Do not create a temporary GitHub test page, modify application code, or change Supabase configuration for this check now.
- **Current state:** No GitHub application files, Supabase configuration, database schema, or user session were changed during this review.
- **Next action (later):** When the user chooses to resume authentication verification, perform a controlled test on Android Chrome that confirms the refresh request succeeds, the rotated access/refresh tokens are safely persisted, and the authenticated `me` request still succeeds. Never request or expose session tokens.


### 2026-11-28 — Profile / NID / Account Card security hardening v7 backup recovered

- **Area:** Supabase profile metadata permissions, NID verification writes, and server-only account-card / approved-NID / audit tables.
- **Why this task was done:** The user confirmed the v7 SQL was saved in Supabase Notebook but did not have a separate local copy. The GitHub SQL-backups directory and roadmap needed to be brought up to date.
- **SQL recovery source:** Retrieved the exact statement body recorded for migration version `20261128170143`, name `profile_nid_card_security_v7`, from `supabase_migrations.schema_migrations`. This is the executed migration statement body, not a reconstructed summary.
- **Supabase Notebook reference:** `Lotto BD - NID + Account Card Security Hardening Backup v7`, ID `26526241-53a8-4716-b7a5-32d552c12dd1`. The Notebook metadata was visible; the Notebook-content connector returned an empty response, so the exact executed SQL was recovered from migration history instead.
- **What the migration does:** Restricts authenticated profile reads to approved columns; restricts profile insert/update to approved columns; removes authenticated client insert/update/delete access to NID verification records while retaining SELECT; revokes all anon/authenticated access to `account_cards`, `nid_approved_details`, and `admin_audit_log`.
- **Data impact:** The recorded SQL contains grants, revokes, and a policy drop; it contains no row deletion or data update statements.
- **GitHub backup:** Added `supabase/sql-backups/003-profile-nid-card-security-v7/003-profile-nid-card-security-v7.sql`. The file includes the exact recorded SQL body and source metadata.
- **Migration mirror:** Added `supabase/migrations/20261128170143_profile_nid_card_security_v7.sql` as a repository copy of the already-applied migration. Adding this file does not execute the SQL again.
- **Verification:** The SQL body was read from the recorded migration statement array. The migration version/name match the previously confirmed applied migration. GitHub files are to be re-fetched after writes to verify exact content.
- **Commit trail:** SQL backup commit: `c4d3037c242fb402c2ca446581d2ca51179d833a`; migration mirror commit: `ab8aa3ae9fc27bc4265d903789fe751d04fff902`.
- **Remaining risk / next action:** Verify the GitHub copies byte-for-byte against the recovered statement body and ensure the migration file is not accidentally re-applied to the already-migrated production database. No new SQL was executed in this documentation task.


### 2026-11-28 — Pre-deposit/withdrawal readiness audit and Profile build repair

- **Area:** Authentication session refresh, Profile frontend compile, Supabase RLS/grants/storage, Edge Functions, and financial-backend readiness.
- **Why this task was done:** User asked to finish remaining checks before beginning Deposit and Withdrawal implementation.
- **Project health:** Supabase project is ACTIVE_HEALTHY. Current migration history includes v1-v7, with v7 applied as `20261128170143_profile_nid_card_security_v7`.
- **Authentication refresh evidence:** Supabase logs show 8 successful HTTP 200 refresh-token requests from the published GitHub Pages origin during the last 24 hours. One additional request returned HTTP 400 (`refresh_token_not_found`). The successful published-origin requests establish that refresh works in production; the failed request means invalid/old-token recovery still needs a deliberate user-session test. Do not treat the one 400 as proof that all refresh attempts fail.
- **Database permissions:** Confirmed RLS enabled on all six project-owned public tables. Authenticated users have own-row SELECT on profiles and profile_verifications; profile INSERT is limited to id/full_name; profile UPDATE is limited to full_name/email/avatar_url. Authenticated/anon have no table privileges on account_cards, nid_approved_details, or admin_audit_log. Service-role privileges are retained for server operations.
- **NID storage:** The `profile-verification-documents` bucket is private, has a 400 KiB file-size limit, and allows JPEG, PNG, and PDF. Storage policies allow authenticated users to read/upload only within their own user-ID folder.
- **Edge Functions:** `auth` is ACTIVE version 11 and `account-security` is ACTIVE version 1. Both have `verify_jwt=false` and manually validate bearer tokens through Supabase Auth; the functions use wildcard CORS at present. `account-security` currently exposes `card.get`, `card.create`, `card.reveal`, `nid.submit`, and `verification.get`. It does not yet expose administrator approve/reject/review actions. No real authenticated card/NID invocation test was performed in this audit because no user access token was requested or exposed.
- **Security Advisor:** No health lints. Security findings: RLS enabled/no policy INFO for server-only `account_cards`, `admin_audit_log`, `auth_rate_limits`, and `nid_approved_details` (expected for tables whose client grants are revoked); WARN that leaked-password protection is disabled. Performance INFO: four unindexed foreign keys on audit/review metadata. No database changes were made to address these findings.
- **Financial backend readiness:** Public schema contains only `profiles`, `auth_rate_limits`, `profile_verifications`, `nid_approved_details`, `account_cards`, and `admin_audit_log`. No wallet, deposits, withdrawals, payment requests, ledger, or transaction tables/functions exist. Existing Deposit/Withdrawal screens therefore remain demo UI and cannot move real money.
- **Build issue found and corrected:** Latest GitHub Actions build failed because literal `\\n` sequences had been inserted between state declarations in `app/m/UserProfiles/page.tsx`. Replaced those malformed sequences with actual line breaks in commit `daa6fecc71675b150be086c3036401e56f431431`.
- **Current CI status:** Workflow run `46171937283` for commit `daa6fecc71675b150be086c3036401e56f431431` was still in progress at the time of this entry. Do not claim build/deployment success until the run completes successfully.
- **Dependency risk:** The failed workflow's dependency install reported Next.js 15.5.6 as vulnerable and npm reported 3 vulnerabilities (2 high, 1 critical). Dependency upgrade and audit remediation are not included in this Profile-only repair and must be handled before production financial flows.
- **Remaining blockers before real-money Deposit/Withdrawal:** (1) confirm current GitHub Actions build/deploy passes; (2) upgrade/audit vulnerable frontend dependencies; (3) enable leaked-password protection; (4) restrict Edge Function CORS to the production site and approved local development origins; (5) design and implement server-side payment provider/webhook verification, immutable wallet ledger, idempotency, deposit reconciliation, withdrawal approval/risk checks, and admin audit trail; (6) implement admin NID review actions and verify role authorization. Every SQL change requires its exact backup to be saved and checked before execution.
- **Files/services changed in this audit:** Only `app/m/UserProfiles/page.tsx` was corrected. No SQL or Edge Function configuration was changed.

### 2026-11-28 — Profile completion gate and remaining work recorded

- **Area:** Profile / NID verification / Account Card / Auth security
- **Why this task was done:** User explicitly instructed that all remaining Profile work must be recorded in the roadmap and completed before any work begins on other application files, including Deposit and Withdrawal.
- **Profile completion gate (all remain open until verified):**
  1. **Admin NID Approve/Reject workflow — Pending.** Implement secure admin-only review actions, enforce trusted admin authorization from `app_metadata` (never user-editable metadata), record reviewer/time/reason, and test approve/reject.
  2. **Approved NID details workflow — Pending.** On approval, securely copy verified NID fields into `nid_approved_details`; define how the user Profile retrieves and displays only the approved details without exposing private records to other users.
  3. **Email verification — Pending.** Design and implement verified contact-email ownership confirmation and update the Profile UI/status. Existing app identity uses an internal `.invalid` email mapping, so contact-email verification must be separate from the hidden Auth identity; verify Supabase provider/template/delivery configuration first.
  4. **Real user-session Profile testing — Pending.** Test Profile on the published GitHub Pages site using the user's own authenticated browser session: card creation/reveal/hide, NID upload/submission/status, profile edits, session restoration/expiry behavior, and authorization boundaries. Never request passwords or access/refresh tokens.
  5. **Leaked Password Protection — Pending.** Enable Supabase Auth leaked-password protection and verify the effective setting and password rejection behavior.
- **Account Card finding:** The live schema has `public.account_cards` with one row per Auth user, a unique 16-digit card number, and `pin_ciphertext`. The active `account-security` Edge Function implements `card.create`: it validates a four-digit non-repeating PIN, generates a random card number, encrypts the PIN using AES-256-GCM with the server-side `CARD_PIN_ENCRYPTION_KEY`, and writes the row using the service role. Therefore, direct SQL insertion is not the safe creation path; SQL cannot safely substitute the function's secret-backed encryption flow.
- **Account Card status:** Two Auth users and two matching Profile rows exist; `account_cards` currently has 0 rows. Card creation for the intended profile(s) remains pending user selection and authenticated session-based creation. No card numbers or PINs were generated in this task.
- **SQL / data changes:** Read-only checks only. No SQL mutation was executed. No SQL backup was needed because no SQL was run.
- **Files/services changed:** Only `roadmap/ROADMAP.md`.
- **Scope lock:** Do not inspect or modify Deposit, Withdrawal, Wallet, or unrelated application files while this Profile completion gate is open. Work only on Profile-related files, the required admin review flow, Auth settings, and necessary Profile backend/security components.
- **Next action:** Confirm which existing Profile account(s) should receive a card and arrange each user's own four-digit PIN through the authenticated Profile `card.create` flow. Then proceed with the five Profile completion items in order, documenting each pause, blocker, test, and completion here.


### 2026-11-29 — Admin User Management preflight and authorization owner confirmed

- **Area:** Admin Panel / User Management / trusted authorization
- **Approval:** User explicitly selected **Md Rasedul Islam** as the sole Admin and authorized the required inspection, backup, roadmap, GitHub file work, and Supabase Edge Function work for this feature.
- **Preflight findings (read-only):**
  - Supabase project is ACTIVE_HEALTHY; PostgreSQL 17.12.
  - Existing Auth users: two. Neither currently has `app_metadata.role = "admin"`; both profiles are active. The selected account is Md Rasedul Islam. The other existing account remains a normal user.
  - `public.profiles` already contains `account_status` constrained to `active`, `suspended`, and `blocked`.
  - `public.admin_audit_log` already exists with actor, target, action, entity, details, and timestamp columns. RLS is enabled. It is intended for server-only writes.
  - All six current public tables have RLS enabled. No new table is required for the planned User Management feature.
  - Existing AuthGate checks only whether a user is authenticated; it does not authorize an Admin role. The Admin Panel root currently has no admin guard. GitHub Pages is a static export, so middleware.ts is not an available security boundary.
  - Existing `auth` and `account-security` Edge Functions currently use manual bearer-token verification and wildcard CORS. New Admin endpoints must independently validate the bearer token and require trusted `app_metadata.role === "admin"` before every privileged operation.
  - Supabase Security Advisor currently reports leaked-password protection disabled (WARN). Four RLS-enabled server-only tables without policies are informational findings and must remain inaccessible to anon/authenticated clients.
- **SQL backup / decision:** Created Supabase Notebook **Admin User Management - SQL Preflight Backup** (ID: `57441b8e-a9ae-47c5-9bec-cfac37d1217f`). It stores read-only schema, RLS, and grants verification queries. **No DDL/DML SQL is currently required** for User Management because the needed profile status and audit structures already exist. No SQL mutation was executed; therefore this is a preflight SQL backup record, not an executed migration or a database data dump. If implementation later proves a schema change necessary, exact migration SQL must be saved and reviewed before execution.
- **Role assignment method:** The selected Admin role must be assigned only through the Supabase Auth Admin API from a trusted server-side operation, preserving existing provider metadata and setting `app_metadata.role = "admin"`. Never use `user_metadata`, a browser-supplied role, or public bootstrap credentials.
- **Feature scope now active:** Complete Admin Panel User Management for desktop and mobile; separate CSS files; admin-only route guard; dedicated `admin-user-management` Edge Function; paginated/searchable user listing; controlled account status changes; server-side audit logging. Do not expand into Deposit, Withdrawal, Wallet, or other Admin modules.
- **Profile roadmap preserved:** The five Profile completion items above remain Pending and are not marked complete or discarded. User explicitly reprioritized Admin User Management as the current workstream.
- **Files/services changed in this preflight:** Only this roadmap file and the Supabase preflight notebook. No application source files, Edge Functions, Auth metadata, or database rows were modified.
- **Verification:** Confirmed live schema, migrations, Edge Function versions/configuration, Security Advisor, and Auth metadata with read-only checks. Confirmed the GitHub Admin Panel root currently renders a preview without an admin authorization guard.
- **Next action:** Implement the dedicated Admin Edge Function and UI/guards, assign the sole trusted Admin role through a secure server-side path, then test Admin success, normal-user denial, unauthenticated denial, direct URL access, and API-level denial. Verify the GitHub Pages build and Edge Function deployment before declaring completion.


### 2026-11-29 — Admin User Management implementation

- **Area:** Admin Panel / User Management
- **Changes:** Added a dedicated `admin-user-management` Edge Function (ACTIVE v1) without modifying the existing `auth` or `account-security` functions.
- **Authorization:** Every request verifies the bearer token with Supabase Auth and requires trusted `app_metadata.role === "admin"`. The endpoint exposes only a session authorization result, paginated user listing, and controlled account-status updates.
- **Data scope:** Reads the existing `profiles` fields needed for the user list. Status updates use the existing `profiles.account_status` and write to the existing server-only `admin_audit_log`. No tables, columns, policies, SQL functions, triggers, or SQL schema were changed.
- **Safeguards:** Rejects non-admin callers; prevents an administrator from changing their own status or another admin's status; requires a reason for status changes; attempts to roll back a profile status change if audit logging fails. Sensitive NID/card/IP fields are not returned.
- **Frontend:** Added reusable `AdminRouteGuard` and `adminApi`; protected Admin Panel root and User Management route; added searchable/paginated user list, account-status dialog, and separate desktop/mobile CSS.
- **GitHub files:** Added `components/AdminRouteGuard.tsx`, `components/adminApi.ts`, and `supabase/functions/admin-user-management/index.ts`; updated Admin Panel root and User Management page; added User Management desktop/mobile styles.
- **SQL safety:** No SQL was executed. No existing SQL function, table, row, policy, or schema was modified.
- **Existing services:** Existing Supabase `auth` v12 and `account-security` v2 were left unchanged.
- **Remaining setup/blockers:** The selected sole Admin account still needs trusted `app_metadata.role = "admin"` assigned through Supabase Dashboard/Auth Admin. The connected tools do not expose a safe direct Auth-user metadata update operation. Do not create a public bootstrap endpoint. Account status currently updates the existing profile status field; enforcing sign-in denial for suspended/blocked accounts requires a separately reviewed change to the existing authentication flow and is not claimed complete here.
- **Verification:** Edge Function deployment returned ACTIVE v1. GitHub Pages workflow/build status is pending; do not treat the frontend as deployed until the latest run succeeds. Admin and non-admin live API tests remain pending until the sole Admin role is assigned.



### 2026-11-29 — Historical SQL backup recovery and roadmap gap correction

- **Area:** Supabase SQL backup archive / project roadmap completeness
- **Why this task was done:** User identified that some earlier SQL backups and roadmap history had been omitted, creating gaps in the project record. This recovery restores the exact applied migration SQL from the production migration ledger and records the remaining unrecoverable items explicitly.
- **Source of truth:** Read-only inspection of `supabase_migrations.schema_migrations` in Supabase project `vdmvgafybznsdyfartfo`. The ledger currently reports five applied migrations:
  1. `20261128061915_create_profiles`
  2. `20261128061936_restrict_profile_insert_columns`
  3. `20261128063740_auth_rate_limits`
  4. `20261128162652_lotto_bd_nid_account_card_secure_schema_v6`
  5. `20261128170143_profile_nid_card_security_v7`
- **Recovered exact SQL backups:** Added five separate files under `supabase/sql-backups/applied-migrations/`, each containing the statement body read from the migration ledger, with its applied version/name and an explicit warning that it is a recovery copy and must not be re-run:
  - `001-create-profiles.sql`
  - `002-restrict-profile-insert-columns.sql`
  - `003-auth-rate-limits.sql`
  - `004-lotto-bd-nid-account-card-secure-schema-v6.sql`
  - `005-profile-nid-card-security-v7.sql`
- **Existing archive retained:** The earlier v7 backup at `supabase/sql-backups/003-profile-nid-card-security-v7/003-profile-nid-card-security-v7.sql` and migration mirror at `supabase/migrations/20261128170143_profile_nid_card_security_v7.sql` were not overwritten or removed. The new canonical recovery folder preserves all five applied migration records in ledger order.
- **Important distinction:** These five files are backups of SQL that is already applied in production. They are not new migrations and must never be executed again against the current production database.
- **Other historical SQL records found:** Supabase Notebook metadata confirms saved records for `profiles service_role permissions`, `mobile identity mapping for password auth`, NID/account-card drafts v2-v7, and the Admin User Management read-only preflight. The Notebook-content retrieval interface returned empty content for the referenced notebooks; therefore the exact SQL body for the service_role permission grant and mobile identity mapping change has NOT been recovered into a standalone GitHub SQL file in this pass. Their Notebook references remain recorded elsewhere in this roadmap. Do not reconstruct these SQL statements from summaries or execute anything based on them. Recover exact bodies from the Notebook UI/export or another authoritative source before claiming those archive gaps closed.
- **Roadmap correction:** This entry supersedes any earlier statement that the repository contained only two SQL backup records. It also preserves the historical status of the Profile completion gate and the Admin User Management work; neither is silently marked complete by this archive recovery.
- **Database safety:** Only read-only SELECT queries were used to inspect migration history. No SQL mutation, DDL, DML, function deployment, secret change, or database setting change was performed.
- **GitHub changes:** Five new SQL backup files and this roadmap entry only. No application source code was changed.
- **Remaining actions:** (1) recover exact SQL bodies for the service_role permission and mobile identity mapping changes; (2) reopen the Supabase Notebook contents for historical NID/account-card drafts if exact draft archive completeness is required; (3) fetch each newly created GitHub file and compare it with the source migration statement body; (4) continue appending all future changes and pauses here.


### 2026-11-29 — Second-pass recovery attempt for the two historical SQL backups

- **Requested recovery targets:**
  1. Supabase Notebook **SQL Backup - profiles service_role permissions** (ID: `b92a81c9-600e-40b0-9b02-0c3bfb6875b6`).
  2. Supabase Notebook **SQL Backup - mobile identity mapping for password auth** (ID: `8b1a7bdf-7315-461c-829b-889fe4326276`).
- **Notebook metadata:** Both records remain present in the Supabase Notebook listing, including their original names, timestamps, and descriptions.
- **Content retrieval attempts:** Re-requested both Notebook records through the Supabase Notebook content operation multiple times. Each request returned an empty object with no cells or SQL text. Other known notebooks were also tested and returned the same empty result, indicating the current content retrieval interface is not exposing notebook bodies in this session.
- **Repository search:** Searched the connected GitHub repository for the two backup topics and checked the repository file tree and commit history. No exact SQL body or separate historical backup copy for either target was found.
- **What the roadmap can confirm (not a substitute for SQL):**
  - The service-role repair granted only INSERT and SELECT on `public.profiles` to `service_role`; RLS remained enabled and no grants were made to `anon` or `authenticated`.
  - The mobile identity change made `profiles.mobile` NOT NULL, Bangladesh E.164 format-constrained, and UNIQUE. The prior precheck recorded zero rows in `auth.users` and `public.profiles`.
- **Recovery status:** **NOT RECOVERED — exact SQL text remains unavailable.** These descriptions and verified schema outcomes are not sufficient evidence to recreate the original SQL verbatim. No guessed SQL file was created.
- **Required next step:** Export/download each original SQL cell from the Supabase Dashboard Notebook UI, or paste the exact SQL text here. Once received, compare it against the live schema/history as appropriate, label each file accurately as an already-applied historical backup, and commit the exact text to `supabase/sql-backups/`.
- **Safety:** No SQL was executed. No database objects, grants, policies, Edge Functions, secrets, or settings were changed in this recovery attempt. Only this roadmap note was added.


### 2026-11-29 — Two historical SQL Notebook exports recovered

- **Area:** Historical SQL backup archive / roadmap correction
- **Source files:** User-exported Supabase Explorer Notebook PDFs:
  - `SQL Backup - profiles service_role permissions.pdf` (Notebook ID `b92a81c9-600e-40b0-9b02-0c3bfb6875b6`).
  - `SQL Backup - mobile identity mapping for password auth.pdf` (Notebook ID `8b1a7bdf-7315-461c-829b-889fe4326276`).
- **Exact SQL recovered:** Saved the SQL statements exactly as shown in the PDF exports to:
  - `supabase/sql-backups/profiles-service-role-permissions.sql`
  - `supabase/sql-backups/mobile-identity-mapping-password-auth.sql`
- **Notebook execution status:** Both PDF exports explicitly state “Query has not been run” in their respective notebooks. This does not prove the SQL was never applied by another route. The earlier project work history records both changes as applied/verified.
- **Read-only live verification:** Supabase migration ledger still lists the same five applied migrations. Live `public.profiles` has RLS enabled; `mobile` is NOT NULL, has the Bangladesh E.164 format CHECK, and is UNIQUE. No SQL mutation was run during this recovery.
- **Important grant distinction:** The existing roadmap records that `service_role` INSERT and SELECT on `public.profiles` were verified after the original repair. The current table-list inspection confirms the table and RLS state but does not itself independently enumerate role grants.
- **Safety labels:** Both new files are historical recovery copies, not new migrations. Do not execute or re-run them on production.
- **Roadmap correction:** This entry supersedes the earlier “NOT RECOVERED” status for these two specific SQL bodies. The two exact Notebook SQL bodies are now recovered and archived. Other historical NID/account-card draft notebooks remain outside this completed scope.
- **Files/services changed:** Two new SQL backup files and this roadmap entry only. No application code, Edge Functions, secrets, database objects, grants, or settings were changed.
- **Next action:** Historical recovery for these two Notebook SQL backups is complete. Continue with the next approved project task; retain all existing applied-migration backups as recovery-only files.


### 2026-11-29 — Admin User Management Role Management (C: Panel + Dashboard)

- **Area:** Admin User Management / trusted Auth role administration
- **User approval:** User selected option C: provide both Admin Panel role controls and a Supabase Dashboard manual fallback.
- **Security design:** Role authorization uses only trusted `app_metadata.role === "admin"`; no authorization decision uses user-editable `user_metadata`. The existing `admin-user-management` Edge Function continues to verify the bearer token with Supabase Auth before every action.
- **Primary-admin safeguard:** Only the previously designated primary Admin account may invoke role-management actions. That primary Admin account is protected from role removal through the Edge Function. Other Admin accounts may use the existing User Management/status tools but cannot promote/demote roles. Do not change the protected primary account manually in the Dashboard.
- **Backend:** Extended `admin-user-management` with `users.update-role`; it preserves unrelated existing app_metadata fields, adds/removes only the `role` field, requires a reason, writes `admin_audit_log`, and attempts to restore previous app_metadata if audit logging fails. User-list response now includes whether the caller may manage roles.
- **Deployment:** Supabase Edge Function `admin-user-management` deployed ACTIVE version 2, `verify_jwt=false` as before; the function manually validates the bearer token and checks the trusted Admin claim. Existing `auth` and `account-security` functions were not modified.
- **Frontend:** Updated Admin User Management page with Promote to Admin / Remove Admin controls, a required reason/confirmation dialog, role status labels, and an emergency Dashboard fallback guide. Added desktop styling; existing mobile CSS wraps controls.
- **Dashboard fallback:** The page documents Authentication → Users → edit `app_metadata` (never `user_metadata`), preserving other metadata fields. Dashboard changes bypass this app's automatic audit insert, so the operator must separately record operator, target, reason, and time.
- **Files changed:** `supabase/functions/admin-user-management/index.ts`, `app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/User-Management/page.tsx`, `app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/User-Management/desktop.css`, plus this roadmap entry.
- **Database / SQL:** No SQL executed. No tables, columns, grants, policies, triggers, or schema objects changed; existing `admin_audit_log` is reused.
- **Verification status:** Edge Function deployment returned ACTIVE v2. GitHub files were re-fetched after commit for integrity review. Authenticated promote/remove, non-primary Admin denial, unauthenticated denial, audit rollback, and live mobile/browser UI tests remain pending because no live user access token/browser session was used. GitHub Pages build/deploy status must be checked before treating the frontend as live.
- **Concurrency note:** The primary-admin-only control prevents other Admin accounts from racing role changes. Rapid simultaneous role changes by the primary account remain a test case; do not use Dashboard edits while a Panel role change is in progress.
- **Next action:** Verify the GitHub Actions build/deploy, then test from the primary Admin's own logged-in browser: list users, promote a test account, confirm its trusted Admin access, remove the role, and confirm denial. Also test normal Admin cannot manage roles and unauthenticated callers are denied. Do not test by modifying the protected primary Admin.

### 2026-11-29 — Admin Panel independent shell and User Management dialog repair

- **Area:** Admin Panel layout / User Management UI / GitHub Pages build
- **Approval:** User explicitly approved correcting the existing frontend, creating required new files, and committing the work.
- **Verified blocker before change:** Latest Actions run #340 (commit `eaa6e5e2eb394b6dd2103e2cbb0fe2fa0acec51f`) compiled Next.js but failed during lint on unescaped quotation marks and apostrophe in the User Management role fallback instructions; deploy was skipped.
- **Admin layout:** Added a dedicated Admin layout and shell with its own fixed header, fullscreen navigation drawer, independent footer, and mobile quick-navigation bar. Admin routes are wrapped in the existing AdminRouteGuard. Customer SiteShell is removed from the Admin Panel root and User Management page.
- **User Management dialog:** Replaced the native platform select with a custom in-page status picker; reduced the modal backdrop opacity; added bounded viewport height, internal scrolling, and mobile-safe action layout.
- **Build lint repair:** Escaped quoted role JSON and apostrophe in JSX text.
- **SQL:** No SQL executed and no database or Supabase service changed.
- **Historical SQL backup verification:** The repository contains the two recovered notebook SQL backups at `supabase/sql-backups/profiles-service-role-permissions.sql` and `supabase/sql-backups/mobile-identity-mapping-password-auth.sql`, plus five applied-migration recovery files under `supabase/sql-backups/applied-migrations/`. The historical SQL files are recovery copies; do not re-run them on production. Earlier roadmap records identify the remaining NID/account-card draft notebook exports as not yet fully archived.
- **Roadmap status:** This entry records the approved UI changes. It does not mark the GitHub Pages deployment successful; the new Actions run must complete successfully before production availability is claimed.


### 2026-11-29 — Admin NID Verification Management implementation

- **Area:** Admin Panel / NID identity verification
- **Approval:** User explicitly approved implementation and requested careful verification.
- **Live schema findings:** `public.profile_verifications`, `public.nid_approved_details`, and `public.admin_audit_log` already exist. Required six NID fields exist. RLS is enabled on all three tables. No verification submissions or approved NID rows existed at the time of inspection.
- **Storage findings:** Private bucket `profile-verification-documents` exists with a 400 KiB file-size limit and JPEG, PNG, PDF MIME types. Existing Storage policies let users access only their own folder; the Admin Function uses a 60-second signed URL after validating the stored path's user folder.
- **Security design:** No direct `anon` or `authenticated` table grants/policies were added. A new SECURITY INVOKER RPC is executable only by `service_role`; the Edge Function first validates the bearer token with Auth and requires trusted `app_metadata.role = admin`.
- **Atomic edit behavior:** The RPC locks the verification row, updates only the six NID identity fields, mirrors changes to `nid_approved_details` only when the source verification is already approved, and writes an audit record in the same transaction. If the approved mirror is missing or audit insert fails, PostgreSQL rolls back the entire operation. Verification status is not changed by an edit.
- **Backup:** Saved and read back before applying: `supabase/sql-backups/007-admin-nid-verification-edit/007-admin-nid-verification-edit.sql`.
- **Migration:** `supabase/migrations/20261129000200_admin_nid_verification_edit.sql`; applied successfully after exact backup/migration content comparison.
- **Database verification:** Confirmed the RPC is SECURITY INVOKER; EXECUTE is true for `service_role` and false for `authenticated`, `anon`, and `PUBLIC`.
- **Files added/updated:** New Admin NID Verification page and CSS; new typed API helper; new Edge Function source; Admin navigation link. No existing customer UX or other Admin sections intentionally changed.
- **Implementation status:** Frontend and Edge Function source committed; function deployment and CI/build verification remain to be completed.
- **Remaining checks:** Verify deployed function version/source, GitHub Actions build/deploy, and authenticated Admin browser workflow. No live verification rows were available for a real edit test.

### 2026-11-29 — Admin NID Verification Approve / Reject workflow

- **User approval:** User explicitly requested adding the Approve and Reject actions to the Admin NID Verification page.
- **Business rules:** Only Pending submissions can be reviewed. Rejection requires a reason (5–1000 characters). Approval requires all six NID identity fields and a stored document. A new/resubmitted Pending request does not replace an existing approved NID record; the existing approved record remains active until the new request is successfully approved.
- **Database backup:** Added and read back `supabase/sql-backups/008-admin-nid-review-decisions/008-admin-nid-review-decisions.sql` before applying any SQL. The migration file `supabase/migrations/20261129000300_admin_nid_review_decisions.sql` was fetched back and compared byte-for-byte with the backup; exact match confirmed.
- **Database migration:** Applied `admin_nid_review_decisions`. The new `SECURITY INVOKER` RPC locks the Pending verification row, changes the review status and reviewer metadata, upserts the active approved NID details only on approval, and writes an audit event in the same transaction. Any failure rolls back all changes. It does not alter table grants or RLS policies.
- **Permissions verification:** `admin_review_profile_verification` is not SECURITY DEFINER. EXECUTE is granted to `service_role` only; `authenticated`, `anon`, and `PUBLIC` are denied. The Edge Function independently verifies the bearer token and trusted `app_metadata.role = admin`.
- **Edge Function:** Updated `admin-profile-verification` and deployed ACTIVE version 3. Added `verifications.review`; no approve/reject action is available to non-Admin callers. Repeated review of a non-Pending row is rejected.
- **Frontend:** Added Approve and Reject buttons to Pending records only. Approve has an optional review note; Reject requires a reason. The page refreshes after a successful decision. No other Admin modules or customer-facing routes were intentionally changed.
- **GitHub changes:** SQL backup, migration mirror, Edge Function source, NID Verification page, NID Verification CSS, and this roadmap entry.
- **Verification status:** Migration applied; backup/migration exact match confirmed; RPC permissions verified; Edge Function ACTIVE v3. No customer/test NID record was created or modified. Full authenticated Admin browser test is still pending because no live Admin browser session/token was used. GitHub Pages workflow/build must complete successfully before claiming the buttons are live on the published site.

### 2026-11-29 — Customer Profile approved NID details and locked document view

- **User approval:** User explicitly authorized the Profile Verification modal update, including both NID details and the submitted document in locked/read-only presentation.
- **Customer UI:** When the latest verification is approved, show the six approved NID identity fields (full name, father name, mother name, date of birth, district, full address) in locked display rows. Show the approved uploaded image or PDF inline as a view-only preview. Existing Pending, Rejected, and resubmission UI paths remain unchanged.
- **Private document delivery:** Recovered the currently deployed `account-security` Edge Function source (v2) and archived it at `supabase/functions/account-security/index.ts` before updating. Backup was read back and matched the live source exactly.
- **Edge Function v3:** `verification.get` derives the user identity exclusively from the authenticated bearer token, returns NID details only for that user's approved latest verification, validates that the document path is exactly within that user's private folder, and returns a 60-second signed URL. Existing card and NID submission actions were retained.
- **Deployment:** `account-security` deployed ACTIVE version 3 with `verify_jwt=false` retained; function performs its own bearer-token authentication.
- **Files:** Updated the customer Profile page and CSS, added the recovered Edge Function source, and updated this roadmap. No SQL or table/RLS permissions were changed.
- **Security note:** The lock is enforced in the UI (no edit/upload controls for approved records); it is not DRM. A user who is authorized to view their own document may still save or capture what their browser displays.
- **Remaining verification:** Confirm GitHub Actions build/deploy and exercise the approved-user document preview using the owner's authenticated browser session.

### 2026-11-29 — Approved NID document display changed to locked placeholder

- **User request:** Keep the document drop area locked and show the label **Approved NID document**, without displaying the underlying image/PDF.
- **Frontend:** Removed the inline image/PDF preview. The Profile Verification modal now shows a locked document box with the Approved NID document label and a short read-only notice. The six approved NID details remain visible.
- **Backend privacy:** Removed signed-URL generation from `account-security` `verification.get`; the user's browser no longer receives a document URL when loading the approved verification. Document ownership/path validation remains in place.
- **Deployment:** `account-security` deployed ACTIVE version 4; `verify_jwt=false` retained with bearer-token validation performed inside the function.
- **GitHub:** Updated customer Profile page and Edge Function source; both files were read back and matched the committed contents.
- **Remaining verification:** GitHub Pages build/deploy for the latest frontend commit must complete, then verify the modal in a logged-in browser.


### 2026-11-29 — User Management account details, mobile editing, and Audit Logs page

- **User approval:** User approved the User Management updates except all wallet/balance functions, which are explicitly deferred. Do not add or modify a wallet table, balance field, wallet API, or balance adjustment UI in this task.
- **User list:** Added the profile email address and exact account creation date/time to the Admin user cards. Account creation time is sourced from Auth user metadata; email is sourced from the optional real profile email field, not the synthetic internal login email.
- **Manual mobile change:** Added a required-reason mobile edit flow. The Edge Function validates Bangladesh mobile format and uniqueness, updates the profile mobile and the deterministic internal Auth email derived from SHA-256(mobile), and updates user_metadata.mobile. If the profile update or audit insert fails, it attempts to restore the previous Auth identity and/or profile value. The primary Admin account is protected. The user must log in with the new mobile and their existing password after a successful change.
- **Audit Logs UI:** Added a separate Audit Logs page and Admin drawer navigation. It reads `public.admin_audit_log` through the trusted `admin-user-management` Edge Function, joins actor/target profile labels, and provides search, action filter, details/reason expansion, and pagination.
- **Backend security:** Added `users.update-mobile` and `audit.list` actions to `admin-user-management`. All requests still require a valid bearer token and trusted `app_metadata.role = admin`. Service-role credentials remain server-side. Existing status and role controls were retained.
- **Deployment:** `admin-user-management` deployed ACTIVE version 6 with `verify_jwt=false` preserved because the function validates the bearer token itself.
- **Database:** No SQL was executed. No database schema, grants, RLS, or policies changed. Wallet/balance functionality was not implemented.
- **Supabase log inventory:** Read-only inspection found exactly one application audit table in non-system database schemas: `public.admin_audit_log`. Supabase unified platform logs exposed 10 sources in the last-24-hour query: `auth_audit_logs`, `auth_logs`, `edge_logs`, `function_edge_logs`, `function_logs`, `pgbouncer_logs`, `postgres_logs`, `postgrest_logs`, `realtime_logs`, and `storage_logs`. These are log source streams, not 10 public database tables.
- **Platform log limitation:** The Admin Panel currently displays the application `admin_audit_log` only. Supabase platform service logs are not exposed to the browser and cannot be queried with the service-role key; a separate server-side Supabase Management API integration and securely stored Management API access token are required. Do not expose such a token to frontend code.
- **Verification remaining:** Re-fetch deployed function source and confirm ACTIVE version 5; verify GitHub Actions build/deploy for the latest frontend commit; perform authenticated browser tests for list/email/date, mobile change (including new-mobile login), and audit filters. No real user mobile number was changed during implementation.

- **Validation follow-up:** Re-read the deployed source and corrected the escaped-plus regex in Bangladesh mobile normalization before deployment v6. No real user account was changed during this work.


### 2026-11-29 — Admin System Logs / Supabase Management API integration

- **User approval:** User explicitly approved starting the integration and required the Admin Panel updates to be recorded in this roadmap, with SQL backups created whenever SQL is needed.
- **Token setup:** User created a project-scoped Supabase Personal Access Token named `Lotto Platform Logs`, seven-day expiry, Logs capability set to READ, and one project resource. User confirmed saving it in Edge Function Secrets as `MANAGEMENT_API_TOKEN`. The token value was not shared in chat, source code, GitHub, or roadmap.
- **Source inventory:** Confirmed the 10 existing Unified Logs sources: `auth_audit_logs`, `auth_logs`, `edge_logs`, `function_edge_logs`, `function_logs`, `pgbouncer_logs`, `postgres_logs`, `postgrest_logs`, `realtime_logs`, and `storage_logs`. These are log streams, not public database tables.
- **Backend:** Extended `admin-user-management` with `platform.logs.list`. The action first authenticates the bearer token via Supabase Auth and requires trusted `app_metadata.role === "admin"`; it then reads `MANAGEMENT_API_TOKEN` only from the Edge Function environment and calls the Supabase Management API logs endpoint server-side. The PAT is never returned to the client.
- **Query safety:** Source is restricted to the fixed 10-item allowlist; time window is validated to a maximum of 24 hours; page size is capped at 100 and offset at 5000; search is bounded and SQL-escaped; the API query selects timestamp, source, severity, and message only. No log attributes or secrets are returned by this view. Management API failures are logged with status only, never token values.
- **Frontend:** Added a separate System Logs route with stream selector, 24-hour time-range controls, message search, refresh, and paging. Added System Logs to Admin Drawer navigation. Existing application Audit Logs remain separate and unchanged.
- **Deployment:** `admin-user-management` deployed ACTIVE version 8; `verify_jwt=false` remains because the function performs explicit bearer-token validation itself. Version 8 contains the new platform logs action and reads the configured secret name `MANAGEMENT_API_TOKEN`.
- **Database / SQL:** No SQL was required or executed. No database schema, tables, grants, RLS, or policies changed; therefore no SQL backup or migration was created for this task.
- **GitHub files:** Updated `supabase/functions/admin-user-management/index.ts` and `components/AdminShell.tsx`; added `app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/System-Logs/page.tsx` and `page.css`; updated this roadmap.
- **Verification status:** GitHub files were fetched back after commit; Edge Function deployment returned ACTIVE v8. The PAT's live permission and actual Management API response still require an authenticated primary-Admin browser test. The GitHub Pages build/deploy for the frontend commits is not yet confirmed. Do not claim platform log data is visible in production until both tests pass.
- **Scope guard:** No wallet or balance functionality was added or modified. No user account, role, or mobile number was changed.
- **Next:** Check GitHub Actions for the latest frontend commit; then test System Logs as an authenticated Admin. Confirm the endpoint returns records for each source, handles empty sources and expired/invalid PATs safely, and denies unauthenticated/non-Admin callers. Rotate/reissue the seven-day scoped PAT when it expires.


### 2026-11-29 — Eight-digit Customer ID (pre-execution backup checkpoint)

- **User approval:** User approved read-only verification, GitHub SQL backup and roadmap preservation, followed by the database change.
- **Requirements:** Every profile receives a unique 8-digit numeric Customer ID; the first digit must not be zero. Existing two profiles must also receive IDs.
- **Read-only findings:** `public.profiles` had 2 rows and no Customer ID column. One profile has a real email and one has no real email. The existing `set_profiles_updated_at()` trigger is the only user-defined trigger on `profiles`; it only updates `updated_at`. No Customer ID function, trigger, or sequence exists. Existing profile RLS policies and service_role INSERT/SELECT grants were inspected.
- **Compatibility design:** Add a dedicated sequence from 10000000 through 99999999 and a `customer_id` text column with a sequence-backed default, format CHECK, and UNIQUE constraint. Backfill existing profiles from the same sequence. Grant sequence USAGE/SELECT only to `service_role` for server-side registration inserts. No existing function, trigger, policy, table grant, or RLS rule is dropped or replaced.
- **SQL backup:** `supabase/sql-backups/009-customer-id/009-customer-id.sql`.
- **Migration mirror:** `supabase/migrations/20261129000400_customer_id.sql`.
- **Backup verification:** Both files were fetched back and matched the reviewed SQL exactly.
- **Database execution:** Not yet executed at this checkpoint. Execution is permitted only after the exact backup verification above.
- **Remaining verification:** After execution, confirm both existing profiles have distinct 8-digit IDs, default generates a nonzero-leading 8-digit ID for a new profile insert, sequence privileges are restricted to service_role, and the existing trigger/function/RLS/grants remain unchanged.


- **Execution result:** Migration `customer_id` applied successfully to production Supabase.
- **Post-migration verification:** Both existing profiles now have distinct IDs: `10000000` and `10000001`. Both are exactly 8 digits and begin with a nonzero digit. Database counts: 2 profiles, 2 assigned IDs, 2 distinct IDs, 0 invalid IDs.
- **Default behavior:** `profiles.customer_id` is NOT NULL and has a default backed by `public.profiles_customer_id_seq`; future inserts that omit `customer_id` automatically receive the next ID. Sequence range is 10000000–99999999.
- **Uniqueness/format enforcement:** `profiles_customer_id_key` UNIQUE and `profiles_customer_id_format_check` are present.
- **Permissions:** Sequence USAGE is present for `service_role` and owner `postgres`; no USAGE grant appears for `anon` or `authenticated`. Existing service_role table INSERT/SELECT grants remain. No table grants were broadened.
- **Preservation check:** Existing `set_profiles_updated_at()` function and `set_profiles_updated_at` trigger remain unchanged. All three existing `profiles` RLS policies remain unchanged. No existing SQL function or trigger was replaced or dropped.
- **GitHub integrity:** SQL backup and migration were fetched back before execution and matched exactly. Roadmap was updated after successful verification.
- **Remaining scope:** The database now assigns IDs during Registration, but the current Registration response does not yet include the new `customer_id` value. Showing it in the customer Profile or using it in Forgot Password UI requires a separate explicitly scoped frontend/Edge Function update. Existing real email remains optional for one of the two profiles.
- **Status:** Database Customer ID generation and backfill are VERIFIED. No frontend files or Edge Functions were changed in this task.

### 2026-11-29 — Random eight-digit Customer ID generation

- **User approval:** User explicitly approved changing both existing Customer IDs and future generated IDs to random 8-digit values, with the condition that no old SQL function be damaged.
- **Pre-change inspection:** Confirmed the current Customer ID was generated by profiles_customer_id_seq; no existing public function referenced customer_id. Captured the exact existing set_profiles_updated_at() function, its trigger, all three profiles RLS policies, the current Customer ID constraints, and table grants before changing anything.
- **Compatibility / preservation design:** Added a separate public.generate_customer_id() function. It generates a random number from 10000000 through 99999999, checks existing IDs, and uses a transaction-scoped advisory lock to serialize allocations during concurrent registrations. Existing profiles_customer_id_key UNIQUE and profiles_customer_id_format_check constraints remain in force. The old sequence is retained and not dropped; the existing set_profiles_updated_at() function and trigger are not replaced or dropped.
- **Security:** The new generator is SECURITY DEFINER with a fixed search_path (pg_catalog, public). EXECUTE is revoked from PUBLIC, anon, and authenticated; only service_role is granted EXECUTE. The current registration backend uses service_role for profile insertion.
- **SQL backup:** supabase/sql-backups/010-random-customer-id/010-random-customer-id.sql.
- **Migration mirror:** supabase/migrations/20261129050000_random_customer_id.sql.
- **Backup verification:** Both files were fetched back from GitHub before execution; their content matched byte-for-byte (1,530 characters).
- **Database execution:** Supabase migration random_customer_id applied successfully; migration registry version 20261129044542.
- **Data verification:** Both existing profiles now have random IDs 17548506 and 86392929. Database counts: 2 profiles, 2 assigned IDs, 2 distinct IDs, 0 invalid IDs.
- **Generator test:** Generated 1,000 sample IDs; all 1,000 were distinct, all matched the required 8-digit nonzero-leading format, and none collided with the two existing IDs.
- **Default / constraints:** profiles.customer_id remains NOT NULL; its default is now generate_customer_id(). The existing UNIQUE and format CHECK constraints remain present.
- **Old-object preservation check:** set_profiles_updated_at() definition and set_profiles_updated_at trigger remain present and unchanged. All three existing profiles RLS policies remain present. No old function or trigger was dropped or replaced. Existing table grants were not modified.
- **Remaining verification:** A real new Registration should be tested to confirm the service-role profile insert receives an automatically generated random ID end-to-end. No frontend or Edge Function code was changed in this task.
- **Status:** Random Customer ID database generation and existing-ID reassignment are VERIFIED.


### 2026-11-29 — Forgot Password verification and database permission/RLS audit

- **Area:** Password recovery, SQL backup integrity, database access control.
- **Forgot Password backend:** The deployed `forgot-password` Edge Function was confirmed ACTIVE at version 4. Supabase logs showed the Admin Auth user-update request returned HTTP 200 and the Edge Function request returned HTTP 200. This confirms the Auth password-update API accepted the update; a successful subsequent Login with the new password remains the final user-side confirmation.
- **Recovery-flow security limitation:** The approved flow intentionally uses Full Name, Mobile, Email, and Customer ID without OTP/email-link verification. These static details do not prove control of the email address; this residual account-takeover risk remains documented and no OTP was added.
- **Random Customer ID backup integrity:** Confirmed `supabase/sql-backups/010-random-customer-id/010-random-customer-id.sql` exists in GitHub. Its Git blob SHA is identical to the migration mirror `supabase/migrations/20261129050000_random_customer_id.sql` (`07e9645db4288ce3abdf2e8f3a43fe5e7b98a4b6`), confirming both files are the same committed content (1,530 bytes). Production migration registry includes `20261129044542 random_customer_id`.
- **RLS audit:** All six application tables in `public` have RLS enabled. `profiles` has three owner-scoped policies; `profile_verifications` has one owner-scoped SELECT policy. `account_cards`, `admin_audit_log`, `auth_rate_limits`, and `nid_approved_details` have RLS enabled with zero policies; this is currently a service-role-only design, and the inspected table grants show no `anon` or `authenticated` table grants for those tables. Do not add policies unless a client-side access requirement is explicitly approved.
- **Storage audit:** `storage.objects` has RLS enabled. The two inspected policies restrict reads and uploads to the signed-in user's own folder in bucket `profile-verification-documents`. No client DELETE policy was found in the inspected policy list.
- **Function permissions:** Public SECURITY DEFINER application functions inspected (`consume_auth_rate_limit`, `generate_customer_id`, `admin_review_profile_verification`, `admin_update_profile_verification`) are executable by `service_role` only; `anon` and `authenticated` cannot execute them. `set_profiles_updated_at()` remains callable by authenticated as a trigger function; it is not an application RPC. No public SECURITY DEFINER function was found executable by anon/authenticated in this inspection.
- **Schema permissions:** `anon`, `authenticated`, and `service_role` have USAGE but not CREATE on `public` and `storage` schemas.
- **Supabase Security Advisor:** Four informational RLS-enabled/no-policy findings correspond to the four service-role-only tables above. One warning remains: leaked-password protection is disabled. This should be reviewed in Supabase Auth password-security settings.
- **Performance Advisor:** Four unindexed foreign-key findings: two on `admin_audit_log`, one on `nid_approved_details`, and one on `profile_verifications`. These are performance improvements, not missing access policies. No index changes were made.
- **Health Advisor:** No findings returned.
- **Scope / preservation:** This audit used read-only database queries and advisors. No SQL was executed, no policies/grants/functions/triggers were changed, and no wallet/balance objects were touched. No new SQL backup is needed because this audit made no database changes.
- **Remaining actions:** Consider enabling leaked-password protection; review the four missing-index findings and the four policy-free tables before any future client-facing access is introduced. Verify a fresh Login with the newly reset password. Keep the existing no-OTP recovery limitation visible until the user chooses an ownership-verification method.
- **Status:** Roadmap/backup presence and current application RLS/grant posture checked; no unauthorized database changes performed.

### 2026-11-29 — Deposit & Withdrawal System: Approved Scope and Phase 1 Checkpoint

- **User approval:** User selected the complete Deposit and Withdrawal implementation, planned and delivered step-by-step across Database, secure Backend, Admin Panel, and User Frontend. This approval is limited to the Deposit/Withdrawal financial-system scope; unrelated modules and existing Wallet/Balance behavior must not be changed.
- **Implementation phases:** Phase 1 — inspect existing financial-related database/GitHub components and finalize database architecture; Phase 2 — secure Supabase Edge Function backend; Phase 3 — Admin Deposit/Withdrawal management; Phase 4 — customer Deposit/Withdrawal frontend; Phase 5 — security and end-to-end testing.
- **Current checkpoint:** Phase 1 is the active phase. Existing project/database inspection found no Deposit, Withdrawal, or Wallet Ledger tables/functions/triggers. Existing application tables, RLS policies, grants, functions, and triggers must be preserved unless a separately reviewed change is explicitly required and approved.
- **Deposit proof requirements:** Payment screenshot upload is explicitly excluded. Do not add a payment screenshot upload UI, screenshot backend, or a dedicated private screenshot Storage bucket. Bangladesh local-method requests must collect Transaction ID and Sender Number. USDT BEP20 requests must collect Transaction Hash and Wallet Address.
- **Deposit controls:** Prevent duplicate Transaction IDs/Hashes; issue a unique Deposit Reference Number for each request; route requests to Admin review; credit the wallet only after valid Admin approval and successful backend/database processing. Never credit based only on customer-submitted values.
- **SQL safety gate:** Before any SQL execution, review the complete SQL, save it as a GitHub backup, fetch the backup and migration mirror back, and verify exact byte-for-byte equality. Only then may the approved SQL be executed. Preserve existing functions, triggers, policies, grants, and unrelated database objects.
- **Roadmap maintenance:** Update this roadmap at each meaningful phase checkpoint, including scope decisions, files/SQL artifacts, deployments, verification evidence, unresolved tests, and next actions. After each roadmap write, fetch the committed file again and verify the saved content.
- **Status:** Scope and exclusions recorded. Phase 1 inspection/architecture work is in progress; no Deposit/Withdrawal database or application implementation has been made by this checkpoint. No SQL has been executed for this financial-system scope.
- **Next:** Complete read-only inspection of the current Deposit/Withdrawal frontend and relevant database/security objects, then document and review the proposed schema and transaction/ledger invariants before creating any SQL backup or applying database changes.

### 2026-11-29 — Deposit + Withdrawal Backend First, Then Combined Admin/User Frontend

- **Updated user instruction and authorization:** User explicitly directed that Deposit and Withdrawal backend must be completed together first. Only after both backends are complete should the Admin Panel and User Frontend be completed together as one combined delivery. Work is authorized to begin within this exact scope.
- **Revised delivery order:** (1) Database architecture and migration for both Deposit and Withdrawal together. (2) Implement and deploy the complete shared financial backend for both flows. (3) Test both backend flows, ledger invariants, authorization, duplicate prevention, idempotency, and failure/rollback behavior. (4) Only after backend completion, implement Admin Deposit + Withdrawal management and customer Deposit + Withdrawal frontend together. (5) Run integrated end-to-end and security tests.
- **Read-only repository findings:** Existing customer Deposit page is demo-only and currently contains a required payment screenshot field and a simulated verification/confirmation flow. Existing Withdrawal page is demo-only and only displays a local demo notice. No financial Edge Function exists in the deployed function inventory.
- **Read-only database findings:** The public schema currently contains six application tables (profiles, auth_rate_limits, profile_verifications, nid_approved_details, account_cards, admin_audit_log). No Deposit request, Withdrawal request, Wallet balance, or Wallet ledger table/function/trigger was found. All six existing tables have RLS enabled. Existing policies/grants/functions are documented in the audit and must remain intact.
- **Existing trusted backend:** auth is ACTIVE v14; admin-user-management ACTIVE v8; admin-profile-verification ACTIVE v4; account-security ACTIVE v6; other existing functions were inventoried. Existing Admin authorization uses trusted app_metadata.role; financial backend must follow the same trusted-claim model and must not trust user-editable metadata.
- **Deposit rules retained:** No screenshot UI, Storage bucket, or screenshot upload backend. Bangladesh local payment verification collects Transaction ID and Sender Number. USDT is limited to BEP20 and collects Transaction Hash and sending Wallet Address. Enforce duplicate external transaction reference prevention and unique internal Deposit Reference Number. Admin approval is required before funds are credited.
- **Withdrawal backend requirements:** Authenticated owner submits a request with method, destination, amount, and currency/network; server validates available funds and atomically reserves/debits funds into a pending state; Admin decision is audited; rejection/cancellation releases the reserved amount exactly once; approval finalizes the reserved amount exactly once. No client may directly edit balances or ledger entries.
- **Financial integrity requirements:** Use integer minor units for BDT (poisha) and fixed-precision numeric for USDT; never use JavaScript floating-point arithmetic as the authoritative amount. Use an append-only ledger and database transactions/row locks for balance-affecting operations. Every mutation must be idempotent and linked to its request/reference. Prevent negative available balances and double approval/rejection. Keep all service-role credentials server-side.
- **Payment-method scope:** Existing demo config currently contains multiple channel placeholders and several crypto networks. These are not production configuration. The backend must validate against server-side enabled payment-method configuration; never trust method, network, receiving address, or fees supplied by the browser. Do not silently activate placeholder payment destinations.
- **Roadmap checkpoint:** The revised sequence and read-only findings are recorded here. No financial SQL has been executed, no financial Edge Function has been deployed, and no Admin/User financial UI has been modified in this checkpoint.
- **Next action:** Complete the detailed database transaction model and review the exact SQL. Save the reviewed SQL as a GitHub backup and migration mirror, fetch both back and verify byte-for-byte equality before applying the migration. After the database is verified, implement both Deposit and Withdrawal backend actions together.

### 2026-11-29 — Financial Core Database Migration and Edge Function Deployment Checkpoint

- **Database backup gate:** Created `supabase/sql-backups/011-deposit-withdrawal-financial-core/011-deposit-withdrawal-financial-core.sql` and migration mirror `supabase/migrations/20261129070000_deposit_withdrawal_financial_core.sql`. Both were fetched back from GitHub before execution and confirmed byte-for-byte identical (18,085 characters; identical Git blob SHA `e9489305288b2a52aafe6255bc320730c58689ab`).
- **Database deployment:** Applied migration `deposit_withdrawal_financial_core` successfully to production Supabase.
- **New tables:** `wallet_accounts`, `wallet_ledger`, `deposit_requests`, `withdrawal_requests`, and `financial_payment_methods`. All five have RLS enabled; no anon/authenticated table grants or client policies were added. Existing tables/policies were not intentionally altered.
- **Atomic financial operations:** Added service-role-only RPCs for wallet retrieval, deposit creation, withdrawal creation/reservation, deposit approval/rejection, and withdrawal approve/reject/paid transitions. Withdrawal creation locks the wallet row, checks available funds, reserves the requested amount, and records a ledger entry in one database transaction. Deposit approval credits only after review and records a ledger entry in the same transaction. Unique external transaction reference and internal request references are enforced.
- **Edge Function:** Added `supabase/functions/financial/index.ts`, committed and fetched back for exact-content verification. Deployed `financial` Edge Function ACTIVE v2 with `verify_jwt=false` because it validates bearer tokens internally using Auth `getUser`; Admin actions require trusted `app_metadata.role === 'admin'`. Includes user wallet/deposit/withdrawal/ledger retrieval and creation, Admin request listing/review, and Admin payment-method configuration endpoints.
- **Verification:** Confirmed all five financial tables exist with RLS enabled; all financial RPCs exist and their EXECUTE ACL is restricted to `service_role` (plus database owner). Confirmed financial Edge Function ACTIVE v2. Security Advisor reports the new policy-free RLS tables as INFO; this is intentional service-role-only access. Existing leaked-password protection warning remains. Performance Advisor shows new unindexed reviewer/actor foreign keys; existing prior findings also remain. Health Advisor returned no findings.
- **Not yet complete:** No live authenticated customer/Admin browser token was used, no real-user financial transaction was created, no end-to-end test was run, and no production payment destination has been configured. `financial_payment_methods` has no enabled payment methods yet, so customer requests must remain unavailable until the Admin configuration UI is built and destinations are explicitly configured. Do not represent the financial system as ready to receive or pay real funds.
- **Revised sequence still applies:** Complete backend hardening and authenticated/negative/idempotency tests first; then implement Admin Deposit + Withdrawal and customer Deposit + Withdrawal frontend together. Do not modify the existing Deposit/Withdrawal customer UI until that combined frontend phase.


### 2026-11-29 — Financial hardening and Deposit/Withdrawal UI integration checkpoint

- **Reinspection:** Confirmed Supabase project vdmvgafybznsdyfartfo is ACTIVE_HEALTHY and financial Edge Function is ACTIVE v2. Re-read the deployed financial Edge Function source and database RPC definitions before changing the integration.
- **Withdrawal failure handling:** Added failed as a valid transition from approved. When Admin marks an approved payout as failed, the database transaction releases the reserved withdrawal amount and fee back to available balance, writes a ledger release entry, updates the request status, and records the Admin audit event. Row locking and transition checks prevent a second release.
- **SQL backup gate:** Saved migration 012 in supabase/sql-backups/012-financial-withdrawal-failure-and-indexes/012-financial-withdrawal-failure-and-indexes.sql and mirrored it at supabase/migrations/20261129130000_financial_withdrawal_failure_and_indexes.sql. Both were fetched back and verified byte-for-byte identical (blob SHA 49993d02a5a0cfe7819f40471e984b05bb676305) before applying. Migration applied successfully.
- **Migration 012 scope:** Added indexes for deposit reviewed_by, withdrawal reviewed_by, and wallet ledger actor_user_id. Replaced the withdrawal review RPC to support failed after approved. The ledger release uses the existing allowed withdrawal_release entry type and a single per-request idempotency key.
- **Constraint follow-up:** Read-only inspection found the existing withdrawal status CHECK did not permit failed. Saved migration 013 backup and mirror at supabase/sql-backups/013-withdrawal-failed-status/013-withdrawal-failed-status.sql and supabase/migrations/20261129131500_withdrawal_failed_status.sql. Exact byte match verified (blob SHA 423041d565255d8910d5a43a206e90286e80fc8d); migration applied successfully.
- **Verification:** Confirmed all three new indexes exist. Confirmed the updated RPC definition contains the approved-to-failed release path. Performance Advisor now reports only four pre-existing unindexed foreign keys on admin_audit_log, nid_approved_details, and profile_verifications; financial reviewer/actor FK findings are resolved. Policy-free financial RLS tables remain intentional service-role-only access.
- **Shared API client:** Added lib/financialApi.ts with authenticated Edge Function requests, typed payment/record interfaces, and integer atomic-unit conversion helpers (BDT poisha; USDT 1e6).
- **Customer Deposit UI:** Replaced the demo-only deposit page with live enabled-method loading, BDT local and USDT BEP20 selection, configured receiving destination display, sender number/wallet address and transaction ID/hash collection, request submission, status/history display, and no screenshot upload.
- **Customer Withdrawal UI:** Replaced the demo-only withdrawal page with live wallet balances, enabled method loading, BDT/USDT BEP20 selection, destination collection, server-side reservation request, and request history.
- **Admin Deposit UI:** Replaced demo logo-only settings with payment destination configuration (disabled by default unless explicitly enabled), deposit queue, transaction details, and approve/reject controls.
- **Admin Withdrawal UI:** Replaced demo logo-only settings with pending/approved/paid/rejected/failed filters, approve/reject, mark-paid, and payout-failed/release actions. Existing AdminRouteGuard/AdminShell remain in force.
- **Important incomplete items:** No authenticated customer/Admin access token was supplied for live API transactions; no real receiving destinations have been configured; no end-to-end payment or payout was executed. The Edge Function still lacks request-level idempotency keys for create requests, and Admin payment-method upsert plus audit insertion are separate operations. Admin request lists currently identify customers by user UUID rather than a joined display profile. These must be addressed before production readiness.
- **Build verification:** GitHub Actions build status for these commits has not yet been confirmed. Do not represent this delivery as production-ready until build/typecheck, authenticated customer/Admin tests, duplicate/concurrent request tests, and wallet/ledger reconciliation pass.


### 2026-11-29 — Withdrawal Management controls, Hold workflow, and independent method configuration

- **Area:** Admin Withdrawal Management, customer Withdrawal method selection, financial database and Edge Function.
- **User approval:** User explicitly requested inspection and implementation of minimum withdrawal Admin controls, method-specific logo URL settings, Rejected / Approved / Hold handling, and all necessary supporting functions.
- **Read-only findings before changes:** The existing Admin page only exposed Pending, Approved, Rejected, Paid, and Failed actions. There was no Hold transition or withdrawal-specific Admin configuration UI. The database had only shared Deposit/Withdrawal method fee/minimum/maximum/enabled values, and public.financial_payment_methods.logo_url already existed. The existing review RPC supported approved/rejected/paid/failed but not Hold.
- **Database migration 016:** Added withdrawal_min_amount_atomic, initialized from each method's previous minimum to preserve existing behavior; added held_from_status; extended withdrawal status with on_hold; replaced the withdrawal creation and review RPCs. Hold retains reserved funds and records whether the request was Pending or Approved before the hold. Release Hold restores that exact prior state. Rejection from Pending releases the reserved amount and fee; rejection from Approved or a Hold originating from Approved also releases the reservation and fee exactly once. Paid settles the reserved amount; Failed releases the reservation. Every decision is recorded in admin_audit_log.
- **SQL backup gate 016:** Saved supabase/sql-backups/016-withdrawal-controls-hold-and-minimums/016-withdrawal-controls-hold-and-minimums.sql and migration mirror supabase/migrations/20261129160000_withdrawal_controls_hold_and_minimums.sql. Both were fetched back and verified byte-for-byte identical (10,649 characters; blob SHA 1f3053c3079c963eb4ceacaca9c3d086abad95fb) before applying. Migration applied successfully.
- **Database migration 017:** Made withdrawal controls independent from Deposit settings by adding withdrawal_max_amount_atomic, withdrawal_fee_atomic, and withdrawal_enabled. Existing values were copied from the former shared settings so current customer behavior was preserved. The withdrawal RPC now validates against the withdrawal-specific enabled flag, min, max, and fee.
- **SQL backup gate 017:** Saved supabase/sql-backups/017-independent-withdrawal-method-controls/017-independent-withdrawal-method-controls.sql and migration mirror supabase/migrations/20261129170000_independent_withdrawal_method_controls.sql. Both were fetched back and verified byte-for-byte identical (4,804 characters; blob SHA 6b1de4ce15640465c4bfc94a16a976db565ebac) before applying. Migration applied successfully.
- **Constraint correction / migration 018:** Removed the legacy constraint that compared the withdrawal minimum against the Deposit maximum. Withdrawal min/max now validate against each other, independently of Deposit limits.
- **SQL backup gate 018:** Saved supabase/sql-backups/018-decouple-withdrawal-and-deposit-limits/018-decouple-withdrawal-and-deposit-limits.sql and migration mirror supabase/migrations/20261129180000_decouple_withdrawal_and_deposit_limits.sql. Both were fetched back and verified byte-for-byte identical (310 characters; blob SHA feb526343ce1f322d2b57360e1c5bcf7731bf63a) before applying. Migration applied successfully.
- **Edge Function:** Updated supabase/functions/financial/index.ts with authenticated withdrawal-methods.list, Admin-only admin.withdrawal.methods.list and admin.withdrawal.methods.update actions. Admin method update validates HTTPS logo URLs, positive min/max values, nonnegative fee lower than the minimum, and the enabled flag; changes are written to the Admin audit log. The existing Admin payment-method upsert was made backward-compatible with the new columns by preserving withdrawal settings when Deposit settings are edited. Deployed financial ACTIVE version 8; bearer tokens are validated inside the function and Admin authorization continues to use trusted app_metadata.role.
- **Admin UI:** Rebuilt app/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Withdrawal-Management/page.tsx and its CSS. Added per-method minimum, maximum, fee, enable/disable, and HTTPS logo URL controls; logo preview; request filters including Hold; customer/reference/destination/fee/timestamp details; Admin reason notes; Approve, Reject, Hold, Release Hold, Mark Paid, and Payout Failed actions. Approved and held-approved rejection/failure release reserved balances through the atomic RPC.
- **Customer Withdrawal UI:** Updated app/Client/Wallets/Withdrawal/page.tsx and withdrawal.css to use the withdrawal-specific method list, show configured logos and withdrawal limits/fees, constrain amount input by the Admin-set min/max, and display Hold status and Admin note.
- **Shared types:** Updated lib/financialApi.ts with withdrawal configuration and held-state types.
- **Preservation:** Existing Deposit minimum, maximum, fee, enabled state, destination and branding fields were not intentionally changed by the new withdrawal-specific controls. Initial withdrawal settings were copied from the previous shared values: bKash BDT 100.00, Nagad BDT 10.00, Rocket BDT 100.00, and USDT BEP20 1.000000; all four withdrawal methods remain enabled, with existing maximums and zero fees preserved.
- **Verification performed:** Read-only database inspection confirmed the new withdrawal-specific columns, current method settings, status/held-state constraints, and updated RPC definitions. Supabase Edge Function inventory confirmed financial ACTIVE v8. Security Advisor showed the same intentional service-role-only RLS tables and the pre-existing leaked-password-protection warning; Performance Advisor showed the same pre-existing unindexed foreign keys/unused indexes; Health Advisor returned no findings. No wallet balances, withdrawal requests, or ledger entries were changed during this implementation.
- **Not yet verified:** No authenticated Admin/customer browser session was used to save settings or execute real Hold/Release/Approve/Reject/Paid/Failed transitions. No live withdrawal was created or paid. GitHub Pages build/deploy for the latest frontend commit is still pending; do not claim production UI availability until the Actions run succeeds and the page is tested in the browser.
- **Next actions:** Wait for GitHub Actions build/deploy; then sign in as Admin, save one method's withdrawal settings, verify the customer form reflects its logo/min/max/fee and disabled state, and exercise the workflow on a safe test withdrawal while reconciling wallet balance and ledger after each transition.


### 2026-11-29 — Atomic audit for Admin withdrawal method settings

- **Area:** Financial Edge Function / withdrawal method configuration audit integrity.
- **Why this follow-up was made:** During final review, the initial Admin method-settings endpoint updated financial_payment_methods and inserted the Admin audit record as two separate requests. A failure in the second request could have left a setting change without its audit event.
- **Database migration 019:** Added financial_admin_update_withdrawal_method, a SECURITY DEFINER RPC with a fixed search_path. It validates method ID, min/max/fee relationships, enabled state, and HTTPS logo URL; updates the method and inserts the Admin audit event in the same database transaction.
- **SQL backup gate 019:** Saved supabase/sql-backups/019-atomic-withdrawal-method-admin-update/019-atomic-withdrawal-method-admin-update.sql and migration mirror supabase/migrations/20261129190000_atomic_withdrawal_method_admin_update.sql. Both were fetched back and verified byte-for-byte identical (3,024 characters; blob SHA f388a60dd949878b0f6a28693871b7ec1909d673) before applying. Migration applied successfully.
- **Edge Function:** Updated admin.withdrawal.methods.update to call the new atomic RPC after validating the authenticated Admin claim. Deployed financial Edge Function ACTIVE version 10.
- **Verification:** Read-only query confirmed the RPC definition and EXECUTE privileges for postgres/service_role only; current method configuration and withdrawal-specific constraints remain valid. Security/Performance/Health Advisors returned the same previously documented findings; no new finding was introduced by this migration.
- **Remaining tests:** Admin browser save and audit-row verification remain pending until an authenticated Admin session is used. No wallet balance, withdrawal request, or ledger row was modified by this follow-up.


- **Final integration follow-up:** Updated the existing Admin Deposit payment-method upsert to preserve the shared logo URL and USDT QR URL when those fields are omitted, so editing Deposit settings cannot silently clear a logo configured from Withdrawal Management. Re-deployed the financial Edge Function ACTIVE version 10. This was a compatibility/preservation fix; no additional SQL was required.


### 2026-11-29 — Correct Pending withdrawal rejection to release reserved funds

- **Area:** Financial withdrawal review RPC / wallet and ledger integrity.
- **Why this correction was necessary:** Final accounting review confirmed that financial_create_withdrawal reserves the requested amount and fee immediately when a request is submitted, while its status is still Pending. The initial Hold workflow patch had only released funds for Approved and Hold-from-Approved rejections. That would have left a Pending rejection's reservation locked.
- **Database migration 020:** Updated financial_review_withdrawal so Rejected from Pending, Approved, or Hold (regardless of whether the hold originated from Pending or Approved) releases the reserved amount and fee exactly once. Failed remains restricted to Approved or Hold-from-Approved. Hold and Release Hold preserve the existing reservation; Paid settles it. Row locking, reserved-balance checks, unique ledger idempotency keys, terminal-state transition checks, and Admin audit insertion remain in the same database transaction.
- **SQL backup gate 020:** Saved supabase/sql-backups/020-release-pending-withdrawal-reservations/020-release-pending-withdrawal-reservations.sql and migration mirror supabase/migrations/20261129200000_release_pending_withdrawal_reservations.sql. Both were fetched back and verified byte-for-byte identical (5,989 characters; blob SHA e803a5e18a05ae8c76319f8b7faf2be5d0f68811) before applying. Migration applied successfully.
- **Verification boundary:** The deployed function definition and database constraints will be re-read to confirm the new release branch. No live customer withdrawal, wallet balance, or ledger entry was changed for testing. A real authenticated workflow test remains required before claiming end-to-end verification.


### 2026-12-03 — Ticket Number Reuse Hotfix for legacy/cached clients

- **Area:** Ticket Purchase number availability, legacy Edge Function action, and user-facing guidance.
- **Verified production state:** Supabase `currency-system` was ACTIVE at v12. The two Draw-wide unique constraints had already been removed by the approved `ticket_capacity_reusable_numbers_v1` migration. The per-ticket `ticket_purchase_number_once` constraint remains, as do globally unique `ticket_issues.ticket_code` and `ticket_registry.ticket_code` constraints. The purchase RPC validates exactly 11 distinct numbers per ticket.
- **Root cause found:** The pre-change `ticket.sold-numbers` Edge Function action returned every number used in a Draw. The older Ticket Purchase frontend snapshot consumed that response and disabled those numbers globally, even though the database now allows the same number on separate tickets. This made legacy/cached clients behave as if all previously used numbers were permanently unavailable.
- **Live draw audit:** MEGA DHAKA 10 has 6 purchases, 66 number rows and 66 distinct values; the Draw limit is 5,000. The other recent draws were also below their 5,000 limits. No purchase or wallet record was changed by this audit.
- **Backups before hotfix:** Saved the exact pre-change Ticket Purchase page and CSS under `backups/frontend/20261203-ticket-number-reuse-hotfix/`; saved the exact deployed `currency-system` v12 source and metadata in `supabase/function-backups/20261203_currency-system_v12_pre_reuse_hotfix.json`.
- **Edge Function fix:** Kept the legacy `ticket.sold-numbers` action for cached clients, but it now returns an empty `sold_numbers` array plus `numbers_reusable: true`. This prevents old cached pages from globally disabling a number that can be selected on another ticket. Deployed `currency-system` ACTIVE v13.
- **Frontend fix:** Added explicit guidance on the Ticket Purchase page that numbers may repeat across different tickets while each individual ticket must contain 11 unique numbers. Updated the associated CSS.
- **Preservation:** No Ticket ID/Code generation, unique ticket-code constraints, per-ticket duplicate protection, wallet logic, existing purchase RPC, draw data, customer ticket rows, or balances were changed. No SQL migration was needed or applied in this hotfix.
- **Pending verification:** Confirm GitHub Pages build/deployment for the latest commit, then use a controlled authenticated test account to purchase two separate tickets reusing one number and confirm the same number remains selectable. Do not use a real wallet-funded test purchase without a controlled test balance/account.


### 2026-12-03 — Resolve static build failure caused by archived frontend snapshots

- **Finding:** The GitHub Actions production build reached TypeScript validation, then failed because `tsconfig.json` included every `**/*.tsx` file, including archived backup snapshots. The first reported missing import was `backups/frontend/20261202-ticket-purchase-wallet-refresh/SiteShell.tsx` importing a sibling `MenuDrawer` that is intentionally not part of that archive.
- **Backup gate:** Saved the exact pre-change `tsconfig.json` to `backups/config/20261203-tsconfig-before-backup-exclude.json` before editing.
- **Fix:** Added `backups` to `tsconfig.json` `exclude`. Archived backup source files remain preserved in GitHub but are no longer treated as active application source during TypeScript compilation. Existing `node_modules` and `supabase/functions` exclusions remain unchanged.
- **Pending verification:** Re-run GitHub Actions production build and Pages deployment for the new commit. If another independent compile error appears, inspect it before making further changes.

### 2026-12-03 — Service Gov Fee combined payment workflow

- **Area:** Service Gov Fee user payment, Admin review, Supabase schema and Edge Function
- **Approval:** User explicitly approved starting the combined-payment implementation.
- **Verified root cause:** The user page rendered one fee card per fee and each card had its own payment method, transaction reference, proof upload and submit action. The Edge Function required a `fee_key` per submission and stored each payment in `service_gov_fee_payments`. Admin review was also per fee.
- **Backup before changes:** Saved exact copies of the existing user page, user CSS, Admin page, Admin CSS and Edge Function under `backups/20261203-service-gov-fee-combined-payment/`. Saved pre-change DB state reference under `supabase/sql-backups/20261203-service-gov-fee-combined-payment_pre_change_state.sql`; current old payment row count was 0 and acceptance row count was 1. Saved reviewed migration SQL at `supabase/sql-backups/20261203_service_gov_fee_combined_payment_v1.sql`.
- **Database change:** Applied migration `service_gov_fee_combined_payment_v1` (version `20261203042456`). Added `service_gov_fee_payment_batches` with RLS enabled and service_role-only table access. Added `service_gov_fee_review_batch` RPC, executable only by service_role, to approve/reject a complete batch atomically. On approval, it writes all six fee rows to the existing `service_gov_fee_payments` table as approved so the existing six-fee withdrawal gate remains compatible.
- **Edge Function:** Deployed `service-gov-fee` version 5 ACTIVE. New submit action calculates all six fees server-side, accepts one payment method, one transaction ID and one proof, then creates one pending batch. Admin list/review now operates on the combined batch. Legacy per-fee rows and the legacy review action are retained for compatibility; new submissions reject while a legacy fee payment remains pending.
- **Frontend:** User Service Gov Fee page now shows all six fee lines and one total, one payment method selection, one transaction ID, one proof upload and one combined submit. Admin page now displays one combined batch with the six-line fee breakdown, one proof link, and whole-batch Approve/Reject controls. Admin fee-rate and payment-destination settings remain available.
- **Security verification:** Confirmed batch table exists, RLS is enabled, service_role can execute the review RPC, authenticated cannot execute it, and batch table has no public policies. Supabase security advisors still report pre-existing project-wide findings including RLS-enabled tables without policies, existing public SECURITY DEFINER functions, and leaked-password protection disabled. No unrelated function was modified.
- **Live data:** No payment or wallet rows were created, and no user payment was submitted during this work.
- **Remaining verification:** GitHub Pages build/deployment and authenticated end-to-end user/Admin browser testing remain pending. In particular, test one combined submission with a real authorized test payment only when separately approved; then verify Admin approval marks all six legacy fee rows approved and the Withdrawal gate unlocks.


### 2026-12-03 — Service Gov Fee unified fee grid visual refinement

- **Area:** Customer Service Gov Fee mobile layout.
- **Files changed:** `app/Client/ServiceGovfee/page.tsx`, `app/Client/ServiceGovfee/page.css`, and this roadmap.
- **Backup:** Exact pre-refinement page and CSS saved under `backups/20261203-service-gov-fee-unified-grid/` before editing.
- **What changed:** Replaced six individually boxed fee cards with one unified fee breakdown panel. Each fee now appears as a compact aligned row with a subtle divider, index, fee label/rate, and gold amount. The total payable remains a clear summary above the panel. The single combined payment form and one-proof workflow are unchanged.
- **Why:** User requested a more cohesive, polished presentation to improve clarity and customer trust.
- **Preservation:** No payment calculations, fee percentages, API calls, database schema, Edge Function, or payment-review behavior changed.
- **Verification:** Source markup and CSS updated; automated build and deployed mobile visual check remain pending.
- **Next action:** Check GitHub Actions build/deployment, then visually verify the published page on a narrow mobile viewport.


### 2026-12-03 — Ticket Chart visual cleanup

- **Area:** Ticket Chart page (/Ticket/Chart/).
- **Files changed:** app/Ticket/Chart/page.tsx.
- **Backups:** Exact pre-change page and CSS saved under backups/20261203-ticket-chart-cleanup/.
- **Removed from display:** The eyebrow/title/description block (“LOTTO · TICKET PRICES”, “Choose Your Ticket”, and the BDT explanatory sentence), ticket-price badge, prize-pool badge, and Sales Open/Scheduled status badge.
- **Preserved:** Ticket price and prize-pool data loading, currency conversion helpers, draw availability checks, purchase-link gating, draw name/serial, countdown timer, winner payout data and all backend/API logic. Only the specified visible elements were removed; the purchase logic still checks draw status and draw time.
- **Verification:** Source updated on the default branch. GitHub Actions build/deployment check is pending; no live purchase was performed.


### 2026-12-03 — Premium homepage landing page redesign

- **Area:** Main landing page (/).
- **Files changed:** `app/page.tsx`, `app/home.css`, and this roadmap.
- **Backup:** Exact pre-change copies of `app/page.tsx` and `app/home.css` saved under `backups/frontend/20261203-homepage-premium-redesign/`.
- **What changed:** Replaced the old generic Lottery Guide hero and static draw-guide cards with a premium navy/teal/gold landing page, quick navigation, live upcoming-draw panel, configured ticket-tier cards, official-results callout, and a concise How it Works section. Added responsive desktop/mobile styling.
- **Data integrity:** Removed the hardcoded draw-guide dates/balls and fabricated sample result numbers. Live draw and ticket-tier information is loaded from the existing authenticated currency-system API only for signed-in users. Signed-out visitors see a sign-in prompt instead of invented draw data. Official results link to the existing verified results page; no sample winners are shown.
- **Preservation:** Reused the existing SiteShell, AuthProvider, CurrencyProvider, ticket purchase route, Ticket Chart, Ticket Check, Results, Policies, Terms, and Support routes. No Supabase schema, Edge Function, SQL, wallet, purchase, draw, or winner logic was changed.
- **Verification:** First GitHub Actions build exposed one JSX lint error caused by an unescaped apostrophe in the homepage kicker text. Replaced the contraction with plain wording; no other homepage compile/type errors were reported in that run. Follow-up build triggered. Authenticated browser-level visual verification remains outstanding.
- **Backup / commit / deployment reference:** Backup files are included in the same commit; deployment is triggered automatically by the approved push to `main`.
- **Remaining risks:** Draw panel and tier cards require a valid signed-in session because the existing draw API requires authentication. Verify the deployed page on desktop/mobile and with both signed-out and signed-in sessions.


### 2026-12-03 — Frontend global language consistency (in progress)

- **Scope approved:** User-facing Frontend only. Admin Panel files and behavior are explicitly excluded. No Supabase, SQL, Edge Functions, authentication, wallet, payment, ticket, draw, or winner business logic changes are included.
- **Initial audit:** The LanguageProvider stores `lotto-language` in localStorage and exposes a translation helper, but translation coverage is incomplete across user pages. SiteShell navigation was hardcoded in English, and the language selector was only visible inside the authenticated drawer.
- **Changes in this phase:** Added shared navigation translation keys, translated SiteShell bottom navigation and wallet-balance accessibility label, exposed the language selector in the shared header for signed-out and signed-in users, and translated shared menu labels/accessibility names.
- **Backups:** Exact pre-change copies are stored under `backups/frontend/20261203-global-language-fix/`.
- **Preservation:** No Admin Panel source files or backend/financial/ticket logic were modified.
- **Remaining work:** Continue page-by-page translation coverage for authentication, profile, wallet, transaction, ticket, results, policy, terms, support and Service Gov Fee screens; then run production build and deployment verification. Do not mark complete until those checks pass.


### 2026-12-03 — Repair language JSX build errors

- **Finding:** GitHub Actions production build failed because translation expressions in Forgot Password and User Profile JSX were accidentally quoted as plain string literals, breaking JSX parsing.
- **Fix:** Corrected the malformed placeholder/button expressions and translated profile conditional labels and form field labels as executable expressions.
- **Scope:** Only presentation markup in the two user-facing pages and this roadmap. No request payloads, event handlers, API calls, validations, auth/session flows, financial logic, or Admin Panel files changed.
- **Verification:** A new GitHub Actions build is required; do not treat the fix as deployed until the build and deploy jobs succeed.


### 2026-12-03 — Home and Service Gov Fee localization

- **Change:** Added English/Bengali translation keys for the homepage and Service Gov Fee user screens; connected these pages to the existing language provider.
- **Formatting:** The homepage draw date and Service Gov Fee amount now use the selected language locale for presentation only.
- **Scope:** No API payloads, request actions, state transitions, payment validation, financial calculations, backend functions, or Admin Panel files were changed.
- **Verification:** Awaiting GitHub Actions production build after this batch.


### 2026-12-03 — Repair Service Gov Fee translation JSX

- **Finding:** The next production build exposed three remaining quoted translation expressions in Service Gov Fee (rejected-payment text, transaction placeholder, and submit button label).
- **Fix:** Converted them to JSX expressions so the selected language renders correctly.
- **Scope:** UI text only; payment submission function, form fields, payload, fee calculations, destinations, and service calls remain unchanged.
- **Verification:** Re-run GitHub Actions build after this correction.


### 2026-12-03 — Ticket purchase screen localization

- **Change:** Added bilingual labels for ticket purchase selection, ticket ID, confirmation, and checkout status.
- **Preservation:** Ticket selection rules, 11-number validation, purchase locking/idempotency, API request payloads, wallet charging, balance refresh, and draw capacity checks remain unchanged. Only UI text and locale formatting were adjusted.
- **Verification:** GitHub Actions build and deploy checks are pending.


### 2026-12-04 — Repair Ticket Purchase JSX build error

- **Finding:** The latest GitHub Actions build pinpointed one malformed closing quote in the localized checkout button expression.
- **Fix:** Corrected the JSX expression only.
- **Scope:** No ticket purchase logic, payment request, wallet calculation, or Admin Panel code changed.
- **Verification:** A fresh production build is required after this commit.


### 2026-12-04 — Repair Service Gov Fee language locale build error

- **Finding:** Production TypeScript compilation found that the amount formatter referenced the component's `language` variable from module scope.
- **Fix:** Passed the selected language into the formatter explicitly for the total and each fee row.
- **Scope:** Display formatting only; no payment submission logic or backend behavior changed.


### 2026-12-04 — Ticket Chart and Winner Results localization corrections

- **Ticket Chart:** localized countdown units and numeric display, corrected a local variable shadowing the translation function, and translated the page label/rate fallback.
- **Winner Results:** moved rank labels into the component so they use the active language; localized monetary and date formatting.
- **Scope:** Presentation-only changes; draw data requests, winner query parameters, pagination, and result data remain unchanged.
- **Verification:** Awaiting a new GitHub Actions production build.


### 2026-12-04 — Correct Winner Results localization JSX

- **Fix:** Removed the remaining literal escape characters accidentally inserted into the component declaration and passed the selected language into the winner amount formatter.
- **Scope:** Display-only correction; winner data, request body, filtering and pagination remain unchanged.


### 2026-12-04 — Global English/Bengali Frontend language consistency

- **Status:** User-facing Frontend localization implementation completed; final source build and GitHub Pages deployment succeeded for commit `ec03d6df0e7f7def8b967500fdb4364677fd0588` (workflow run `47379275732`).
- **Language controls:** The English/Bengali switch is available in the shared header for signed-in and signed-out visitors and remains available in the menu. Selection continues to persist using the existing `lotto-language` localStorage setting.
- **Coverage:** Shared navigation/menu, homepage, login, registration, forgot password, profile and NID/card UI, deposit, withdrawal, Service Gov Fee, transaction history, Ticket Chart, Ticket Check, Ticket Purchase, My Tickets, Winner Results, Policies, Support and Terms page chrome.
- **Consistency fixes:** Removed duplicate dictionary properties, verified matching English/Bengali dictionary keys, added missing labels and validation/status translations, localized date/number formatting in affected pages, and corrected stale callback dependencies so newly selected language is used by asynchronous UI messages.
- **Build fixes:** Corrected JSX translation-expression errors, localized amount formatter scope, Winner Results rank labels, and marked the shared FeaturePage as a Client Component so Policies/Support prerender correctly. Final GitHub Actions build and deploy both succeeded.
- **Backups:** Exact pre-change source copies are stored under `backups/frontend/20261203-global-language-fix/` for changed Frontend files.
- **Admin exclusion:** No file under `app/Admim-Rasedul/.../Admin-Panel/` was edited. Admin Panel remains unchanged; verified Admin Panel pages do not import the modified SiteShell.
- **Backend/logic preservation:** No Supabase SQL, Edge Function, database schema, API request payload, auth/session flow, wallet, deposit/withdrawal accounting, ticket purchase/draw/winner logic was changed.
- **Translation boundary:** Dynamic user data, ticket/reference IDs, payment identifiers, bank names, and admin-authored `terms_content` remain as stored. Raw server-returned error text may also remain in its original language; translating those requires a separate agreed mapping or bilingual content source and was not implemented by changing backend behavior.
- **Verification boundary:** Production static build and GitHub Pages deployment passed. Authenticated end-to-end visual testing across every route still requires a manual browser check on the live site.


### 2026-12-05 — Ticket ID-only verification v1

- **User-approved scope:** Ticket Verify page accepts only Ticket ID; no Draw ID input required.
- **UI:** Updated `app/Ticket/Chack/page.tsx` to submit the entered code to one RPC, `ticket_verify_by_code_v1`. Input accepts the 20-character `LTH-` historical archive reference and 19-character `LT-` live ticket ID. Removed the Draw ID field and dependency.
- **Database:** Added a new isolated RPC `public.ticket_verify_by_code_v1(text)`. It dispatches by validated Ticket ID prefix and reads either `ticket_issues` + `ticket_draws` + `ticket_winners`, or `historical_winner_tickets` + `historical_winners`.
- **Security:** Function uses a fixed empty search_path, strict ID format validation, returns only ticket/draw/prize verification fields (no mobile/profile data), revokes default PUBLIC execute and grants only to anon/authenticated/service_role.
- **Preservation:** Existing `ticket_verify_public` and `historical_ticket_verify_public_v1` were not replaced or edited. No ticket purchase, number generation, draw, winner, wallet or user data was changed.
- **SQL backup:** `supabase/sql-backups/20261205_ticket_verify_by_code_v1.sql`; migration: `supabase/migrations/20261205120000_ticket_verify_by_code_v1.sql`.
- **Source backups:** `backups/20261205-ticket-verify-id-only/` contains exact pre-change Ticket Verify page, CSS and Roadmap.
- **Database verification:** Tested one existing live ticket (`LT-FC108118D44D4625`), user example historical reference (`LTH-B0433CB142CC4906`), and invalid input. Live and historical IDs returned verified records; invalid input returned `verified=false`. Confirmed anon/authenticated can execute new RPC and PUBLIC cannot. Existing legacy RPCs remain present.
- **Pending:** GitHub Actions static build/deployment and live mobile page verification.


## 2026-12-05 — Notification System (approved start)

### Resource baseline (read-only)
- Supabase project: platform (region ap-northeast-2), status ACTIVE_HEALTHY.
- PostgreSQL database size at audit time: 19,265,203 bytes (reported as 18 MB by pg_size_pretty).
- Supabase Storage: 4 objects, 379,715 bytes total (reported as 371 kB).
- profile-verification-documents: 3 objects, 243,039 bytes.
- service-gov-fee-proofs: 1 object, 136,676 bytes.
- Notification content will be stored in database rows; no Storage bucket or file uploads are planned for v1.
- Dashboard plan quota, bandwidth and billing usage were not available through the inspected project/database tools and remain unverified.

### Pre-change backups
- Exact copies created before Notification System edits:
  - backups/20261205-notification-system/components__SiteShell.tsx.backup
  - backups/20261205-notification-system/admin-panel__page.tsx.backup
  - backups/20261205-notification-system/ROADMAP.md.backup
- Backup commits: 91e06ed2959e431b4d2752833df597aafe513b58; 86a6d469f3cabcc339b788a6ad3c160012e0fae5; 171e0045dce39ca2f51001aef3e8e4795c977bd0.

### Scope and preservation constraints
- Add a separate notification module and header bell/unread count/list.
- Add Admin notification management for manual create/edit/draft/schedule/publish/hide/unhide/delete and audience targeting.
- Support automatic events: Deposit Approved, Withdrawal Approved/Rejected, Ticket Purchase, Winner Result.
- Keep all existing financial, ticket purchase, wallet, withdrawal reservation, draw and winner SQL functions and Edge Function business logic unchanged.
- Use additive notification tables, narrowly scoped policies/grants, and separate event integration only; do not alter existing functions.
- Avoid storing images/files in Supabase Storage in v1.
- No production financial actions or wallet-funded tests.

### Phases
- [x] Read-only resource and event-path audit.
- [x] Create pre-change source/Roadmap backups.
- [x] Record resource baseline and safety constraints in this roadmap.
- [ ] Finalize notification schema, event idempotency and RLS design.
- [ ] Implement isolated notification database migration and save identical SQL backup before any database execution.
- [ ] Implement separate notification backend/API path and automatic event integration without replacing existing business functions.
- [ ] Implement customer notification UI and Admin management UI; preserve existing Admin functionality.
- [ ] Run static/security/regression checks and verify protected function definitions remain unchanged.
- [ ] Apply SQL only after a separate explicit approval; deploy only after separate explicit approval.
- [ ] Verify live behavior with safe non-financial test events and report remaining gaps.

### Current status
- Work started at the user's request.
- Resource baseline captured; three exact pre-change backups created; roadmap updated.
- No SQL has been applied, no Edge Function deployed, no production data changed, and no frontend feature files changed yet.


### Database design draft — 2026-12-05
- [x] Added isolated v1 migration draft: supabase/migrations/20261205150000_notification_system_v1.sql.
- [x] Saved exact SQL backup: supabase/sql-backups/20261205_notification_system_v1.sql.
- [x] Verified migration and backup are byte-for-byte identical by matching Git blob SHA: 53dd3b10f536ffb7caeaf796ce31d01ea60820aa.
- [x] Schema uses notifications + notification_reads, with idempotent event_key, audience targeting, draft/scheduled/published/hidden states, expiry, and separate read receipts.
- [x] Added isolated AFTER triggers for deposit approval, withdrawal approval/rejection, ticket purchase insertion, and winner insertion. Trigger handlers catch and log errors so notification failure does not abort the underlying transaction.
- [x] All notification tables have RLS enabled and direct PUBLIC/anon/authenticated table privileges revoked; service_role access is intended through a separately authenticated Edge Function.
- [ ] Migration is a draft only. It has NOT been applied to Supabase; no database object or production row has changed.
- [ ] Backend, header UI, Admin UI and regression checks remain in progress.


### Notification System implementation progress — 2026-12-05
- [x] Added isolated Supabase Edge Function source at supabase/functions/notification-center/index.ts. It authenticates every request, checks app_metadata.role=admin for management actions, and supports user list/read plus admin list/create/update/delete.
- [x] Added customer NotificationBell component and CSS; header now shows a bell, unread badge, notification dropdown and read receipts.
- [x] Added Admin Panel Notifications page with manual create, targeted/all audience, scheduled publish, draft/hidden status, edit, hide/unhide, delete and history.
- [x] Added Notifications entry to Admin dashboard and Admin navigation.
- [x] Created exact pre-change backup for components/AdminShell.tsx before modifying Admin navigation.
- [x] Rechecked live database columns: deposit_requests.reference_no/user_id/status; withdrawal_requests.reference_no/user_id/status; ticket_purchases.reference_no/user_id/draw_id/charged_currency; ticket_winners.profile_id/winner_rank/prize_amount_bdt_atomic. Draft trigger column references align with these observed columns.
- [ ] Automatic events are NOT active yet: migration remains unapplied and notification-center Edge Function source is NOT deployed.
- [ ] Frontend build/deployment is NOT verified. GitHub Actions run 47469536373 (run #1090) was pending at the last check for commit b18c60c7d5bc9b06d42a6d75628523adca388ed4.
- [ ] Need review build result and resolve any compilation issues before requesting separate deployment authorization.
- [ ] Need SQL security review of the additive migration, then ask separately before applying it.
- [ ] After SQL Apply and Edge Function deployment, test automatic events with safe non-financial events and user/admin access checks.
- **Important boundary:** No SQL has been applied, no Supabase Edge Function deployed, no live financial/ticket/winner operation performed, and no production data changed.

- [x] Added lazy scheduled publishing: when an authenticated user or admin loads notifications, due scheduled rows are promoted to published; no cron/extra storage bucket is required for v1.
- [x] Admin manual notification editor now supports editing title/message, audience/recipient, status, publish time and expiry.
- [ ] Latest GitHub Actions run #1092 (ID 47469599089) for commit 0e7e4fc588f4cb93005228d9336bc37ace8f31de is pending; earlier runs #1088–#1091 were cancelled by newer pushes. Deployment is not yet verified.


### 2026-12-05 — Notification System v1 database and backend activation

- **Approval:** User explicitly authorized the backed-up SQL migration to be applied and the separate `notification-center` Edge Function to be deployed.
- **SQL review:** Rechecked live table columns for deposit_requests, withdrawal_requests, ticket_purchases and ticket_winners. The migration's event references match the live schema. Confirmed winner_rank and winner_type are both text columns.
- **Security hardening before Apply:** Added explicit REVOKE EXECUTE for all four SECURITY DEFINER trigger-handler functions from PUBLIC, anon and authenticated. The notification emitter also has PUBLIC/anon/authenticated execution revoked; only service_role has direct EXECUTE. All functions use an empty search_path and fully qualified object references.
- **Backup:** Updated `supabase/sql-backups/20261205_notification_system_v1.sql` before Apply. The SQL backup and migration file are byte-for-byte identical after the final correction. Final backup commit: `4f3a21879639a0c45a0c8c3d5d944d5832122ca0`; final migration commit: `f8016190d86964ed1b04c7b2a01969626fd336ff`.
- **Database Apply:** Migration `notification_system_v1` applied successfully to Supabase project `vdmvgafybznsdyfartfo`. Created `public.notifications` and `public.notification_reads`, four isolated AFTER triggers, and five notification-only helper functions. No existing financial, ticket, wallet, draw or winner function was replaced.
- **Post-Apply verification:** Both tables exist. All four triggers exist on the expected source tables. All five new functions are SECURITY DEFINER with empty search_path; anon/authenticated EXECUTE is false for every one. RLS is enabled and direct table privileges remain revoked for PUBLIC/anon/authenticated; service_role is the backend access path.
- **Safe functional test:** Called the notification emitter with an internal self-test event targeted only to the primary administrator, confirmed the row was created with expected fields, then deleted the test row. No user broadcast, deposit, withdrawal, ticket purchase, wallet balance, or winner data was created or changed.
- **Edge Function deployment:** Deployed `notification-center` version 1; status ACTIVE; `verify_jwt=true`. The function authenticates the bearer token and checks `app_metadata.role=admin` for admin actions. Existing Edge Functions were not redeployed or modified.
- **Frontend build/deployment:** GitHub Actions run #1094 (ID `47469854248`), commit `3809b0eab97175ccb54d8ff2b38407d213c5df4e`: build completed successfully and GitHub Pages deploy completed successfully.
- **Advisors:** Security advisor still reports 32 RLS-enabled/no-policy findings, including the two notification tables. This is intentional for v1: direct Data API access is revoked and service_role is used only by the authenticated Edge Function. The advisor also reports four pre-existing SECURITY DEFINER RPC warnings (`historical_ticket_verify_public_v1`, `ticket_verify_by_code_v1`, `ticket_verify_public`, `service_gov_fee_withdrawal_guard`); none were changed in this task. Leaked-password protection is also a pre-existing Auth warning. Performance advisor reports unused indexes immediately after creation; this is expected before notification traffic and is not a migration failure.
- **Not yet verified:** A real signed-in browser test of notification list/read, admin create/edit/hide/unhide/delete, scheduled publish, and the four automatic event flows has not been completed. No real deposit, withdrawal, ticket purchase or winner event was triggered for testing. Do not mark end-to-end UI/event behavior fully verified until these tests are performed.
- **Storage:** No Storage bucket or objects were added. Notifications are stored in PostgreSQL only.
- **Remaining next action:** User should open the deployed site, sign in, test the header bell and Admin Panel > Notifications. Then test automatic notifications only during normal approved business flows, or with separately approved controlled test records.


### 2026-12-05 — Header cleanup, full-screen notifications and wallet balance skeleton

- **User-approved scope:** Remove the header language switch and BDT currency selector; make the notification bell open a full-screen view; show a shimmer skeleton until the first wallet balance request completes.
- **Header:** Removed `LanguageSwitcher` and `CurrencySelector` from `components/SiteShell.tsx`. Language selection remains available in the existing Menu Drawer. No currency conversion, wallet currency, or stored global currency logic was changed.
- **Notifications:** Replaced the anchored dropdown with a full-screen notification surface, safe-area padding, scrollable content, close control, Escape-key close, and background-scroll lock. Existing notification API calls, unread count, polling and read-receipt behavior remain.
- **Balance:** Added an animated shimmer placeholder during the initial wallet balance load. Once the first request completes, the real BDT wallet balance is displayed; on request failure, a neutral unavailable marker is shown instead of an endless skeleton. Refresh interval and wallet refresh events remain unchanged.
- **Backups:** Exact pre-change copies saved under `backups/20261205-header-notification-balance/` for SiteShell, NotificationBell TSX/CSS, globals.css and Roadmap. Backup commits: `bdbe0399e2c96c8a9fcdb11d149a4d51806eeca3`, `79d3e775b754965ceb0120342604e7027fc0d476`, `f2f9a8dc6f2e67069f6e9b47e9ad8a9b228ed947`, `d95c5c533f2932fc8115852442e1e3d71dde613c`, `af204a49755be5d0c9242c2e152c3b3207bdea57`.
- **Preservation:** No Admin Panel files, SQL, Supabase Edge Functions, notification database schema, financial APIs, wallet calculations, authentication, or ticket/draw/winner logic were changed.
- **Verification:** Static build and GitHub Pages deployment must pass before calling the task deployed. User browser verification of the new full-screen layout and balance skeleton remains pending.


### 2026-12-05 — Profile header language placement and wallet balance

- **User-approved scope:** Remove the language toggle from the Profile page header, move the language toggle into the Profile Settings drawer, and show the signed-in user's BDT wallet balance in the Profile header.
- **Files changed:** `app/m/UserProfiles/page.tsx`, `app/m/UserProfiles/page.css`.
- **Backup:** Pre-change copies saved under `backups/20261205-profile-header-language-balance/` for both Profile files and this Roadmap. Backup commits: `a49a41240b8babb19d3007f702a06502a8a92415`, `0a8f98001908f39319c5f4bbeb46b1585523c301`, `3018cc4852a10227628ce78ee335d50e95831283`.
- **Language UX:** Removed the language switcher from the Profile topbar and added it inside the Profile Settings drawer, below Account Info / Verification / Last Login. The global Menu Drawer language control remains available; LanguageProvider and translation dictionaries are unchanged.
- **Balance UX:** Profile header now loads the authenticated user's BDT available wallet balance through the existing `financialRequest({action:"wallet.get"})` client helper and formats it with the existing `fromAtomic` utility. A shimmer skeleton appears while the initial request is pending; on failure, a neutral unavailable marker is shown.
- **Preservation:** No SQL, Supabase Edge Function, Admin Panel, auth, card/NID, wallet calculation, currency conversion, or transaction logic was modified. Only the existing wallet read API was reused.
- **Verification:** GitHub Actions build/deploy status must be checked before calling this live. User browser verification remains pending.


### 2026-12-05 — Shared wallet balance display across Landing and Profile

- **User request:** The Profile header balance must look and behave exactly like the Landing page balance, including the same wallet icon, pill design, currency formatting, and loading skeleton.
- **Implementation:** Added shared component `components/WalletBalance.tsx`. Both `components/SiteShell.tsx` (Landing/site header) and `app/m/UserProfiles/page.tsx` now render this same component.
- **Shared behavior:** One implementation handles authenticated wallet loading, BDT available balance formatting, wallet icon, skeleton state, 30-second refresh, focus/visibility refresh, and the existing `lotto:wallet-refresh` event. This avoids visual or behavior drift between the two headers.
- **Styling:** Profile header reuses the exact global `.header-balance` CSS class from the Landing header; removed the separate Profile-only balance badge and skeleton styles.
- **Backup:** Pre-change copies saved under `backups/20261205-shared-wallet-balance/` for SiteShell, Profile page, Profile CSS and Roadmap. Backup commits: `ba597ae610e1bf8fe45911db5991f310bf6b78e2`, `08d79afeee1f6e4103f8ef96baf52a5927e290c1`, `e3e599739512d17cccef3b5109f2f259416b8e6d`, `76550c704ce7d5d7eed4bf4e985aae006cf620b9`.
- **Preservation:** Only frontend display and shared client-side wallet-read code changed. No SQL, Edge Function, Admin Panel, wallet calculation, currency conversion, or transaction logic changed.
- **Verification:** GitHub Actions build/deploy result pending. User should compare Landing and Profile headers after deployment; the shared component guarantees both render the same icon, balance markup, and skeleton.


### 2026-12-05 — Shared WalletBalance build failure diagnosed and fixed

- **Root cause:** GitHub Actions run `47491223502` (#1126) failed in `app/m/UserProfiles/page.css:194` with PostCSS `Unexpected }`. A stale Profile-only balance CSS fragment remained after replacing the custom Profile balance with the shared `.header-balance` component.
- **Fix:** Removed only the orphaned CSS fragment containing the extra closing brace. No TSX, wallet API, auth, database, or financial logic changed.
- **Backup:** The original Profile CSS and other affected files remain preserved in `backups/20261205-shared-wallet-balance/`.
- **Verification:** New GitHub Actions build/deploy run is triggered by this CSS-only fix; final deployment status must be checked separately.


### 2026-12-05 — Remove Service Gov Fee from main Menu Drawer

- **User-approved scope:** Remove the Service Gov Fee navigation button from the main website Menu Drawer only.
- **File changed:** `components/MenuDrawer.tsx` — removed only the `serviceGovFee` navigation entry from the `items` array.
- **Backup:** Pre-change MenuDrawer and Roadmap copies saved under `backups/20261205-remove-service-gov-fee-menu/`. Backup commits: `76c01982d3f34aa9c11d5d2af0d69024c641acb8`, `1a0903eae3406365dac9ee6830078374434f3f38`.
- **Preservation:** Service Gov Fee page, Admin Panel, deposit/payment workflows, Edge Functions, SQL, and existing transaction data remain unchanged.
- **Verification:** GitHub Actions build/deploy status pending; menu removal is source-code complete but not yet confirmed live.


### 2026-12-05 — Game Lobby v1 (isolated backend and Admin management)

- **Approved scope:** Complete the landing-page Game Lobby on the existing feature branch. Keep existing Lottery Draw, Ticket Purchase, Wallet, Auth and Winner behavior unchanged. Game cards remain image-only with no game links/routes.
- **Pre-change backups:** Saved the exact branch versions of the Landing page/CSS, Admin dashboard page, AdminShell/CSS and this roadmap under `backups/20261205-game-lobby/`.
- **Database review:** Confirmed no existing Game Lobby tables or dedicated management Edge Function existed. Existing financial, currency, ticket, winner, auth and notification functions were left untouched.
- **New additive migration:** Added `supabase/migrations/20261205200000_game_lobby_v1.sql` creating only `game_lobby_categories`, `game_lobby_games` and `game_lobby_settings`. All three tables have RLS enabled; direct PUBLIC/anon/authenticated privileges are revoked; service_role is the only database access path for the dedicated backend.
- **SQL backup:** Exact copy saved at `supabase/sql-backups/026-game-lobby-v1/026-game-lobby-v1.sql`. Verified migration and backup contents are byte-for-byte identical; both Git blob SHA values: `3ac5ed8e9bd777c441ccc7080c05dce25bdd8151`.
- **Database apply:** Migration `game_lobby_v1` applied successfully to Supabase project `vdmvgafybznsdyfartfo`; the recorded database migration version is `20261205173140`.
- **Backend design:** Dedicated `game-lobby` Edge Function only; public read action for active lobby data and server-verified `app_metadata.role=admin` for category, game-thumbnail and banner management. No existing Edge Function is modified or redeployed.
- **Admin UX:** Add a separate Game Lobby section to Admin navigation. Admin can add/edit/hide/show/delete categories and game thumbnails, set display order, and change the banner URL. The game name is an internal Admin label only; it is never rendered on public cards. Images accept secure HTTPS URLs or existing local `/platform/` asset paths; no Storage bucket or upload policy is added.
- **Landing UX:** Categories are loaded from the new public read action; the category strip is hidden when there are no active categories. Three thumbnail-only cards remain in each row on desktop and mobile. No game links or routes are created.
- **Build policy:** Do not run npm commands. Use source review, Supabase function deployment checks and repository/Actions checks that do not require a local npm install.
- **Deployment boundary:** The Supabase schema migration and dedicated Edge Function are active. The GitHub Pages frontend remains on this feature branch; the PR is still draft and has not been merged or deployed.


#### 2026-12-05 — Game Lobby v1 verification update

- [x] Corrected the repository migration filename to `supabase/migrations/20261205173140_game_lobby_v1.sql`, matching the version recorded by Supabase after Apply.
- [x] Re-verified the renamed migration and SQL backup are byte-for-byte identical; both Git blob SHA values remain `3ac5ed8e9bd777c441ccc7080c05dce25bdd8151`.
- [x] Confirmed Supabase migration history contains `20261205173140 / game_lobby_v1`.
- [x] Confirmed all three Game Lobby tables exist; RLS is enabled on each; anon/authenticated have no SELECT privilege; service_role has SELECT privilege. No direct Data API table access is granted.
- [x] Confirmed initial state is clean: 0 categories, 0 games, one settings row using the existing local banner path. No dummy game/category rows were inserted.
- [x] Deployed the new isolated `game-lobby` Edge Function as ACTIVE version 1 with `verify_jwt=false` for public lobby reads. Admin management actions independently validate the bearer token with Supabase Auth and require `app_metadata.role=admin`.
- [x] Compared the deployed `game-lobby/index.ts` content with the GitHub branch source; the contents match exactly.
- [x] Verified service_role has INSERT privilege on the existing `admin_audit_log` table for best-effort Game Lobby audit entries.
- [x] Rechecked deployed versions of existing Edge Functions: `financial` v20, `winner-management` v25, `currency-system` v13, `account-security` v11, `auth` v15, `forgot-password` v4, `service-gov-fee` v5, `admin-user-management` v9, `notification-center` v1, `admin-profile-verification` v4 and `admin-bootstrap-self` v3. All match the pre-deployment baseline; none were redeployed or modified.
- [x] Corrected the Admin UI game Show/Hide action to use the dedicated `admin.game.status` action.
- [ ] Do not mark the frontend build as passed: no npm command was run, and no GitHub Actions workflow run exists for this feature branch commit. The existing repository deploy workflow itself runs npm commands on pushes to `main`; it was not triggered.
- [ ] Browser-based verification of Admin category/game CRUD and the public Landing Page refresh/filter behavior remains pending because the frontend branch is not merged/deployed and no authenticated browser session was used.
- **Current boundary:** Supabase schema and the separate Game Lobby Edge Function are active. No existing SQL function, Edge Function, Lottery draw/ticket/wallet/auth logic was changed. No Game Lobby category/game test data was created. PR #2 remains draft; no merge or GitHub Pages deployment was performed.
