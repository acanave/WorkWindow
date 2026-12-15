# Privacy Notice

## Where your work is stored

When Supabase is not configured, WorkWindow saves workspace content in this browser's local storage. It does not sync that local workspace automatically to an account.

When Supabase is configured, email authentication and workspace storage use that Supabase project. The app also caches workspace content and pending edits in local storage, scoped to the signed-in account. Signing out ends access through the interface but does not erase that device cache. Avoid shared browser profiles for private work.

The hosted application uses cloud sync. Browser storage is not a substitute for cloud backups. Clearing it can discard local-only work and unsynced edits; it does not delete cloud records.

## Data handled

Workspace content includes sticky notes, task/project titles and notes, reminders, dates, effort estimates, dated time logs, calendar bookings, blockers, and workflow state. View preferences and unfinished Quick Capture drafts stay on the device and can be included in exported backups. Migrated workspaces retain original legacy records. Supabase handles the sign-in email and authentication session; hosting and authentication providers may retain operational logs under their own policies.

Optional integrations can send a note and a repeat-delivery key to the connected workspace. The operator configures the source label. Check the sending service’s retention policy before connecting it.

When you send `Save:` in the authorized private Telegram chat, Telegram handles the message and the bot passes the note text and an opaque request key to WorkWindow. Quick Capture uses no language model. The sticky becomes part of the cloud workspace and can appear in the device cache and exported backups.

A separate receipt records the owner, project, request key, a hash of the text, note ID, and capture time. WorkWindow keeps these receipts to recognize retries. They have no automatic expiry and are excluded from workspace exports. Dismissing a sticky leaves the receipt and the original Telegram conversation in place.

If you use the optional Telegram planner, the configured assistant receives a summary of the authorized project. It can include task titles, short descriptions, deadlines, blockers, dependency information, and booked time ranges. Recommendations and draft schedules appear in the Telegram conversation. Drafting a schedule does not create calendar entries in WorkWindow.

On deployments with assistant approvals enabled, a task request sent in Telegram passes through the configured assistant. WorkWindow stores the proposed change, including the project and task identifiers, the title and description under review, and the before-and-after values. Approving it also stores a receipt used to recognize retries. The ten-minute review window limits when you can approve. Proposal and receipt records can remain after that window. Workspace JSON exports cover workspace content and omit this separate approval history.

The review link contains a proposal identifier. Opening it requires the owner’s signed-in WorkWindow account to see the proposal. Local-only use does not send tasks to Telegram.

No analytics SDK or advertising tracker is included by the application. That does not imply hosting providers collect no operational data.

## Your controls

- Export backup downloads a JSON copy of the workspace. Keep it private.
- Local-only users can clear browser storage after preserving any needed work.
- You can restore a version 4 backup into an empty local workspace after confirmation. Connected workspaces do not accept backup imports.
- Cloud data deletion or retention changes require the deployment administrator.
- In a save conflict, export the device's edits before discarding them and loading the cloud version.

## Public repository

Source code, schemas, fictional test fixtures, and documentation are public. User workspaces, real screenshots, authentication state, credentials, and private exports must not be committed. Automated secret scanning is a safeguard, not a guarantee that every kind of personal information will be detected.

For a private deployment, its operator controls Supabase access, retention, backups, email delivery, and hosting. Review those providers' policies. Do not post private workspace content or credentials in a public GitHub issue.
