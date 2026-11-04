<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep note attachments in the dedicated private Storage bucket, with owner-scoped metadata and recoverable note trash; use the Storage API for bucket provisioning, never SQL bucket writes, to preserve private files and safe retries.
- Task tracking migrations stay review-only outside the legacy Drizzle journal until separately approved, preserving original note timestamps and optimistic versions.
- Shared Notion access requires verified session plus a backend-provisioned owner/connection/destination binding; users cannot self-grant connector access.
- Notion creates use durable per-task claims and recovery-only retries after uncertain outcomes; never repeat an ambiguous POST or propagate local trash as remote deletion.
- CRM client links: WhatsApp opportunities link to clients by normalized phone (DB trigger in pending 0041; UI also matches by phone so it works before 0041 is applied).
- CRM follow-ups: the scheduler is the SQL function crm_follow_up_tick (owner-locked, idempotent, stop reasons rechecked under row lock); dry_run has CHECK (dry_run) so real sending needs a new reviewed migration plus a server sender using approved Meta templates outside 24 h.
- Follow-up automation is operated only from the CRM Seguimientos panel; Meta template names derive from the text hash and are assigned to rules only when Meta reports APPROVED, so edited text always needs fresh review.
- Background simulation uses an hourly SQL-only clock with owner-private run records and refuses non-dry-run rules; it never invokes a message sender or depends on an open browser.
