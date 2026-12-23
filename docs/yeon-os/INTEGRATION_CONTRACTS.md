# YEON OS — Integration Contracts & Implementation Audit
Updated 2026-12-15 (B, C from wann-planner#1 audit). Originally 2026-11-15. Evidence: live Supabase schema/function metadata and GitHub source on default branches. **No end-to-end writes, deployment, or user-facing smoke tests performed.**

## Status definitions
- **Implemented**: corresponding code, SQL function or enabled trigger exists; runtime success not implied.
- **Verified**: a representative end-to-end operation has been observed and checked, including expected destination state.
- **Proposed**: intended architecture with no confirmed implementation.
- **Unverified**: evidence is insufficient to classify runtime behavior.

## Confirmed infrastructure
- WANN Supabase: `txrxzsrjqwhvjosutotp` (family/planner).
- SHCS Supabase: `meswjzwxldhqkjglnmzt` (SHCS customer site **and** Pilot business operations).
- Repositories: `QURIQURA/wann-planner`, `QURIQURA/pastry-pilot`, `QURIQURA/shcs-order`.
- GitHub code search returned no indexed results; direct source files and database functions/triggers were inspected instead.

## Integration inventory

### A. SHCS order request → Pilot order — IMPLEMENTED, NOT END-TO-END VERIFIED
- SHCS DB `public.accept_order_request(p_request_id uuid)` checks admin permissions, creates/links a customer, inserts into shared `public.orders`, and marks `shco_order_requests` as ACCEPTED with `order_id`.
- The business operational record is already in the same SHCS Supabase project; **do not build a second cross-database handoff without evidence it is needed**.
- `shco_order_requests` and `orders` tables both exist. Current observed table row counts are nonzero; this does not prove a particular handoff succeeded.
- The accepted request initially inserts a Pilot order with `INTAKE` status. This is distinct from a later Pilot `CONFIRMED` state.

### B. Pilot cake order → Planner — VERIFIED (2026-11-15 audit, #1); gap fixes PROPOSED (pastry-pilot#116)
- SHCS DB trigger `trg_sync_confirmed_order_to_planner` (AFTER INSERT/UPDATE on `orders`) → `net.http_post` → WANN RPC `public.sync_kora_order(p_project, p_delivery_task, p_order_link_task)`. Source of truth for the trigger: `QURIQURA/pastry-pilot` migrations.
- Verified: every cake order that passed through `CONFIRMED` had its Planner project, Delivery/Pickup task and order-link task with correct parent and owner; re-sync upserts by the ids stored in `orders.wann_*` (idempotent); due date/time in Australia/Sydney.
- Security: `sync_kora_order` is executable by `postgres`/`service_role` only (anon/authenticated revoked; legacy 2-argument overload removed). Verified live 2026-12-14. The caller authenticates with Vault secret `wann_os_secret_key` (contents not read).
- Current gaps (live until pastry-pilot#116 is deployed): sync only while status is `CONFIRMED`; no per-order request log or re-send; 5 s timeout; link tasks point to the old Lovable preview URL.
- Proposed contract after #116: `CONFIRMED`, `DESIGN`, `PRODUCTION`, `FINAL_TOUCH`, `DELIVERY` create or update; `COMPLETED` updates only an existing project; `INTAKE` never. Requests logged in SHCS `planner_sync_requests` / `planner_sync_recent`; manual re-send `resync_order_to_planner(order_id)`; link `https://quriqura-kora-pilot.oompaya.workers.dev/orders/<id>`. Payload shape unchanged.
- No cancellation path: `orders` has no CANCELLED status for cakes; Planner cleanup on cancel is not defined.

### C. Pilot popup → Planner — VERIFIED (2026-11-15 audit, one popup); retry UNVERIFIED
- SHCS DB BEFORE INSERT/UPDATE trigger `b_sync_popup_order_to_planner` → WANN `public.sync_kora_popup(...)` (service_role only, ownership checks). Upserts project and link task (with start/end time) and re-parents linked production tasks.
- Verified on SND-001: project, link task and 8 production tasks attached; update reached Planner within ~1 s.
- Trigger requires the owner's signed-in session (`auth.uid()`), so service-role/SQL-editor updates to POPUP orders raise; single-user ids are hard-coded by design.
- pastry-pilot#116 changes only the link URL and adds the request log; re-send for popups is by saving the pop-up in Pilot.

### D. Planner childcare schedule persistence — IMPLEMENTED, NOT END-TO-END VERIFIED
- WANN `public.childcare_schedules` exists with RLS enabled and a nonzero row count.
- Planner `src/lib/use-childcare-sync.ts` reads/writes weekly and override schedules, subscribes to realtime changes, and uses localStorage fallback/migration.
- Planner `src/routes/_authenticated/daily.tsx` renders the childcare timeline with date-specific overrides and weekly routine edits.
- Current underlying carer enum uses `Youn` and `Childcare`; display labels use `Yeon` and `Sage`. Keep canonical/storage mappings explicit.
- Runtime realtime delivery, multi-device conflict handling and RLS behavior remain unverified.

### E. Planner availability → Pilot Daily timeline — IMPLEMENTED & DEPLOYED; DATA PATH VERIFIED, UI NOT VERIFIED
- Planner is the source of truth for childcare-derived availability and decides each segment's state.
- Pilot **reuses its existing** DASHBOARD daily timeline and unscheduled queue; it shows Planner availability as a read-only background layer, a capacity line (Available / Allocated / Remaining / Check) and non-blocking conflict chips. Scheduling is never blocked or changed.
- Contract: Pilot edge function `planner-availability` (Pilot owner JWT only) → WANN `public.pilot_availability(p_from, p_to, p_exclude_task_ids)` (service_role only, SECURITY DEFINER). Returns derived segments `{start, end, state, reason, carer, label, override}` per Australia/Sydney date; no raw schedule JSON, no task titles. Failures return `{status: "unavailable", reason}` and the UI shows "Planner availability unavailable", never zero capacity.
- Identity: one Planner user mapped server-side in WANN `public.integration_links (source = 'pilot')`; no ids in the frontend.
- Policy approved by 연 2026-11-15 (final). Pilot operator is Yeon alone. Priority: (1) timed Planner task = busy, whoever the carer (no end time blocks 30 min); (2) Tanji with Yeon = busy, 24 h; (3) Shared / Unassigned = unknown, 24 h; (4) no carer recorded = unknown, 24 h; (5) Tanji with Lach / Tanji at Sage = available 08:00–20:00, check otherwise. Check applies only to confirmed Lach/Sage time. Planner tasks created by Pilot are excluded. 15-minute resolution.
- Allocated = union of Pilot production blocks and daily tasks inside available time.
- Deployed 2026-11-15: WANN migration `pilot_availability` applied and `integration_links` row set (wann-planner#4); Pilot edge function `planner-availability` v1 deployed (verify_jwt off, owner check in code); pastry-pilot#9 merged and built by GitHub Actions.
- **Verified (live, 2026-11-15):** WANN privileges (anon/authenticated cannot execute or read the mapping; service_role can; RLS on, no policies); RPC output matches the stored weekly routine for 2026-11-13..24; Pilot-created Planner tasks are excluded (2026-11-13/14 production blocks no longer counted) while other Planner schedules stay busy (incl. a no-end-time task as 30 min); edge function returns 401 without/with an invalid token and returns the expected segments with the Pilot owner's session; ranges over 14 days return `invalid_range`.
- **Not verified:** the new DASHBOARD layer/capacity line/conflict chip in the deployed UI (the deploy workflow now publishes to the `quriqura-pastry-pilot` Worker after the repo rename, while the signed-in address is the older `quriqura-kora-pilot` Worker, which still serves the previous build); a live Planner override change round-trip; Check on live data (no Lach/Sage time outside 08–20 is recorded yet).
- **Implemented & applied (wann-planner#23, PR #24, migration run 2026-12-14):** the carer routine read per date is the one *effective on that date* — `childcare_schedules.weekly_versions` `[{from, weekly}]`, latest `from <= date` wins, else the base `weekly`; carers are looked up per 15-minute slot. Response shape and Pilot code unchanged.
- **Proposed (wann-planner#25, not deployed):** Hyatt shifts (reason `hyatt`, always busy) follow the same rule — `childcare_schedules.work_weekly_versions` `[{from, weekly:[{day,start,end}]}]`, latest `from <= date` wins, else the base `work_weekly`; per-date `work_overrides` still patch on top. Response shape and Pilot code unchanged.
- Tracking: QURIQURA/pastry-pilot#4.

### F. Pilot production tasks → Planner — PARTIALLY IMPLEMENTED; SCOPE UNVERIFIED
- WANN popup receiver `sync_kora_popup` can re-parent production task IDs into the popup project.
- SHCS DB popup trigger collects linked `planner_task_id` values from `work_session_formula_versions` and `work_blocks`.
- This confirms integration hooks exist, but does **not** establish full coverage or reliability of every production task lifecycle. Inspect work-session sync paths before expanding.

## Security finding — ACTION REQUIRED (no change applied)
The Supabase table listing reported **RLS disabled** on SHCS `public._ddl_probe` and `public._sync_debug_log`. These tables may be accessible to anon/authenticated clients depending on grants. Review purpose, contents, privileges and any consumers. Decide whether to remove obsolete debug tables or enable RLS with suitable policies. **Do not blindly enable RLS without understanding application dependencies.**

## Next verification checklist
1. Use a safe existing order/project pair to verify Pilot CONFIRMED → Planner project, Delivery task and order-link task; do not create a production customer order solely for testing.
2. Inspect popup synchronization network logs and Planner destination, including idempotent re-sync.
3. Inspect SHCS accepted request → Pilot `orders` linkage using non-sensitive IDs only.
4. Verify childcare schedule saves, reloads, overrides, RLS and realtime on an authenticated account.
5. Audit security of cross-project RPC/HTTP handlers, Vault secret use, identity mapping and error/retry paths.
6. Confirm app build/tests and production deployment separately.

## Proposed future contracts
- Read-only authenticated Planner availability for Pilot with Australia/Sydney date semantics and interval provenance.
- Explicit ownership of status transitions, stable IDs, idempotency, retries, observability and minimal data transfer.
- No duplicate editable childcare data in Pilot and no duplicate production workflow in Planner.
