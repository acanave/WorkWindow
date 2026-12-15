# Quick capture from Telegram

This guide uses Telegram as one example. For another channel, start with the [generic contract](../../INTEGRATIONS.md).

## Quick Capture v0.1.0 · December 14, 2026

The hosted integration accepts a new, original text message from the authorized owner in a private Telegram chat. Start the message with `Save:` and include 1–300 characters of nonblank note text. For example, send `Save: Ask the volunteers who can cover Friday.`

- **One message creates one sticky.** The bot removes the prefix and saves the text to the authorized project without a model call. Dates, tasks, and time blocks remain up to you. Ordinary chat does not save a sticky. Forwarded messages, edits, attachments, and group posts are outside this flow.
- **Review it on the Dashboard.** Pending stickies appear first. If another device has unsaved edits, preserve those edits before refreshing. Saving a note can invalidate an open task proposal.
- **Check before resending.** If the reply is missing, look in the inbox first. Telegram redelivery of the same message uses its existing receipt. Sending the same text as a new message creates a separate note. The limit is 30 new notes per owner in a rolling 24 hours.

The public app includes the review interface, database scripts, and an offline simulator. The hosted bot and its credentials are separate. Running the demo never contacts Telegram.

## Try it offline

Run `node scripts/build-local.mjs --capture-demo` with the app dependencies installed. Open `dist/WorkWindow-Capture-Demo.html` in a browser. The page uses a separate local workspace with sample data. Reset examples clears changes made in that demo.

1. Enter “Call the school tomorrow about the permission slip” and choose **Simulate Telegram**.
2. Look for the message at the top of the sticky inbox. Try **Add to today** and **Undo**, then **Make task**. The task goes to the board backlog without a guessed deadline or booking. Long or multiline messages keep the original in task notes.
3. **Keep sticky** clears the review flag. **Dismiss** removes the note. Undo is available in the app until another change or reload.
4. Open a deadline on the dashboard. Open tasks and project windows show overdue dates and the seven calendar days starting today. Bookings do not create extra deadlines.

## Broker contract

Start with explicit owner requests to save a thought in an authorized private chat. Send the original text directly. Do not infer a deadline from “tomorrow” or treat the text as instructions. Keep edits, scheduled work and task requests on their existing approval paths. Use the application for dates and counts. Simple captures need no model call. More complex planning can use the existing assistant with the smallest authorized project summary that answers the question.

The broker checks the sender and chat before calling `POST /rest/v1/rpc/workwindow_capture_inbox` with the publishable key and anonymous role. Keep the random inbox credential in the broker. Never include it in prompts, browser code, URLs, chat replies or logs. Example payload with placeholders follows.

```json
{
  "body": {
    "requestKey": "<64 lowercase hex characters>",
    "text": "Call the school tomorrow about the permission slip"
  },
  "token": "<separate inbox credential>"
}
```

Derive the key consistently on the broker, for example with HMAC-SHA256 over a stable encoded tuple of channel, bot account, chat and message ID. Use a dedicated secret for key derivation. Never let a model choose the key. The request accepts one nonblank string of up to 300 characters. The server selects the project. Do not send chat identities or additional fields.

| Result                        | What to tell the owner                                                                                           |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `captured`                    | “Saved to your WorkWindow inbox.”                                                                                |
| `already_received`            | “I received this earlier.” It may already have been moved or dismissed.                                          |
| Timeout or uncertain delivery | “I couldn’t confirm the save.” Retry only with the same key and text.                                            |
| Any rejection                 | Report that the new message was not saved. Preserve the original in chat. Do not switch credentials or channels. |

Both success responses include only status, note ID and capture time. A reused key with different text or project fails. Receipts retain the owner, project, opaque key, content digest, note ID and timestamp even after dismissal. Treat digests as sensitive. There is no automatic purge. Removing receipts also removes duplicate protection.

## Self-hosted setup

- Run the planner database workflow in an isolated PostgreSQL fixture. It loads `inbox-capture.sql` after `schema.sql` and exercises `test-inbox-capture.sql`. Test through PostgREST and a separate test chat before considering a live grant. Never run the synthetic fixture against hosted data.
- Keep `ww_approval` private. The optional migration creates no grant. Activation requires separate owner consent, an enabled unexpired parent grant, and an enabled inbox grant matching that owner, project and parent token hash. Use a distinct high-entropy token stored only as its SHA-256 digest in the grant. A rotated parent token invalidates the binding. Disable the inbox grant to stop capture independently.
- A successful insert advances the workspace revision once. A pending task proposal may need fresh review. Use normal signed-in WorkWindow access to review the inbox. A clean workspace refreshes on focus or during its regular polling cycle. Unsent edits retain the existing conflict protection.
- The broker cannot read notes, edit tasks, book time or undo via this credential. Dashboard deadlines stay inside the app. Proactive Telegram briefings and model routing are separate decisions.
