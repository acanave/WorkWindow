# WorkWindow engineering case study

Open [index.html](index.html) from a checkout in any modern browser. The three selectable examples are static and work without an account or network access. The images come from the fictional workspace in the public screenshot gallery.

[Publishing workflow](../.github/workflows/showcase.yml) · [Application setup](../README.md) · [Repository boundary](../ARCHITECTURE.md#repository-boundary)

GitHub Pages uses GitHub Actions as its source. Only the default branch can deploy. The workflow stages the HTML, stylesheet and two named screenshots, with relative links that work under the repository subpath. The public app build and database settings are separate. To publish a new version, review the changes and merge to main. Use the manual workflow on main to republish.

Keep examples fictional. Do not add deployment credentials, private links, user exports, chat transcripts, analytics or operational logs.

## Privacy in the featured deployment

These disclosures concern the separately operated personal setup shown in the example. The static case study and the standalone planner do not connect to it.

Optional integrations can send a note and a repeat-delivery key to the connected workspace. The operator configures the source label. Check the sending service’s retention policy before connecting it.

When you send `Save:` in the authorized private Telegram chat, Telegram handles the message and the bot passes the note text and an opaque request key to WorkWindow. Quick Capture uses no language model. The sticky becomes part of the cloud workspace and can appear in the device cache and exported backups.

A separate receipt records the owner, project, request key, a hash of the text, note ID, and capture time. WorkWindow keeps these receipts to recognize retries. They have no automatic expiry and are excluded from workspace exports. Dismissing a sticky leaves the receipt and the original Telegram conversation in place.

If you use the optional Telegram planner, the configured assistant receives a summary of the authorized project. It can include task titles, short descriptions, deadlines, blockers, dependency information, and booked time ranges. Recommendations and draft schedules appear in the Telegram conversation. Drafting a schedule does not create calendar entries in WorkWindow.

On deployments with assistant approvals enabled, a task request sent in Telegram passes through the configured assistant. WorkWindow stores the proposed change, including the project and task identifiers, the title and description under review, and the before-and-after values. Approving it also stores a receipt used to recognize retries. The ten-minute review window limits when you can approve. Proposal and receipt records can remain after that window. Workspace JSON exports cover workspace content and omit this separate approval history.

The review link contains a proposal identifier. Opening it requires the owner’s signed-in WorkWindow account to see the proposal. Local-only use does not send tasks to Telegram.
