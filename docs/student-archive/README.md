# Student archive — preview, do not deploy yet

The student retains their existing UUID, MT5 associations and history. Archived profiles are excluded from the default student directory and total membership count; they can be restored to suspended status, then assigned a new payment date and approved. The administrator directory has an explicit Archivados filter and archive/restore actions.

Virginia is authoritative. The schema-preview.sql expands the existing status constraint without changing any records. Do not apply it until the following release gates are satisfied.

- Confirm current Virginia login, session checks and all student RLS/RPCs reject archived accounts; revoke outstanding sessions when archiving and prevent Auth/migration email flows from accepting archived recipients.
- The existing active-member and MT5 ranking SQL checks only accept active/approved; verify other leaderboards, challenges, billing, communications, license actions, email jobs, notifications, legacy Oregon routes, and in-flight agent jobs. Keep historic records intact. Do not permit automated jobs to reactivate archived users.
- The communication-index.preview.ts is based on the deployed communication function and excludes archived recipients, including from legacy audiences via a second Virginia check. It has a placeholder legacy public key and requires the existing email template; reconcile with deployed source and test before deploying.
- Native agent job discovery checks active owners in several paths; the native queue claim, submission, connector and other server-side sync paths still need audit and testing. Preserve account linkage, avoid destructive revocation.
- Verify a dedicated test profile can be archived, has zero outgoing messages and no new sync jobs, cannot access protected data, disappears from every active directory/ranking, and restores with the same UUID, account history, and a new payment date. Verify admins and active students are unchanged.

No production database migrations or Edge Function deployments have been performed by this preview.
