# Optional integrations

WorkWindow runs locally without an integration. For a standalone installation, skip every step here. To try a fictional inbox in a separate local workspace, run `node scripts/build-local.mjs --capture-demo` after installing dependencies and open `dist/WorkWindow-Capture-Demo.html`. Its Telegram example simulates delivery entirely in the browser.

## Choose the smallest operation

| Need                      | Contract                                                      | Effect                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Suggest a plan            | [Project review](candidates/task-approval/project-review.sql) | Reads a bounded summary of one authorized project. Returns up to ten open tasks and 24 bookings, with omission counts. No calendar writes. |
| Save one explicit thought | [Inbox capture](candidates/task-approval/INBOX.md)            | Inserts a plain sticky and a receipt together. The user can keep, dismiss, add to today or convert it to a task.                           |
| Create or edit a task     | [Task proposals](candidates/task-approval/README.md)          | Prepares a proposal. A signed-in owner reviews the exact change in WorkWindow. Expiry or stale state requires a new proposal.              |

The supplied SQL supports one configured owner and project per installation. It is a starting point for a self-hosted adapter. No hosted bot access, generic webhook server or multi-tenant registration is included.

## Connect a trusted adapter

1. Set up a separate [cloud workspace](docs/cloud-setup.md). Keep the `ww_approval` schema private. On a **fresh test database**, install [schema.sql](candidates/task-approval/schema.sql), then only the optional review and inbox scripts you need. These scripts create objects once. App startup never runs them.
2. Provision the parent grant privately for the exact owner and project with a token hash, expiry and explicit enablement. Set `grant_config.time_zone` to the intended IANA zone, such as `Europe/London`. New installs default to UTC. The planner and daily task limits use the same zone. Enable the approval UI with `VITE_WORKWINDOW_APPROVALS=true` only for task review.
3. For capture, configure a distinct inbox credential bound to the parent. The server sets `inbox_grant.source`. Leave the default `external` for a new integration. Choose `telegram` for a Telegram installation. Both values survive backup and restore. Source labels convey provenance only. The caller cannot select a source, project, owner or role.
4. Verify private sender identity and explicit intent in the adapter before submitting text. Use a publishable key with the anonymous role and the scoped credential in the request body. Never log bodies or put a credential in URLs, browser code, model prompts or `VITE_*` variables. Never use a service-role key.
5. Exercise denied access, repeat delivery, changed text with the same key, lost responses, conflicts and revocation in isolation. Verify no duplicate note after promotion or dismissal. The [database test workflow](.github/workflows/project-review.yml) shows the synthetic fixtures. Never run fixtures against real data.

## Example capture

A form submission can become one sticky. Authenticate the form owner first, then derive a stable request key in the server adapter from the source and delivery ID. Send a POST to `/rest/v1/rpc/workwindow_capture_inbox` with exactly these fields.

```json
{
  "body": {
    "requestKey": "<64 lowercase hexadecimal characters>",
    "text": "Ask volunteers about Friday coverage"
  },
  "token": "<separate inbox credential>"
}
```

Accept only 1–300 characters with nonblank content. The server limits new captures to 30 per owner per rolling 24 hours. A retry with the same key and content returns the earlier receipt. A new key can create a second note. Check an uncertain result before resending. See [privacy and retention](PRIVACY.md).

## Existing installations

The current browser reads version 4 Telegram captures alongside generic notes. An existing database can continue using its existing functions. The new columns are fresh-install options. **Do not rerun the installation scripts over existing data.** Before opting in, stage a separately reviewed migration on a backup, preserve the original source and timezone, update the corresponding functions together and verify the existing adapter. For the original Telegram example those values are `telegram` and `America/Chicago`. Upgrade readers before producing new source values. Older releases may reject backups containing generic captures.
