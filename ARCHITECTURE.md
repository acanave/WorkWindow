# WorkWindow architecture

The default installation runs in a browser. A cloud deployment adds shared persistence across an owner's devices. Each external integration is a separate choice.

| Layer               | Entry points                                                                                                                      | Responsibility                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Application         | [App](src/App.jsx), [Workspace](src/redesign/Workspace.jsx)                                                                       | Choose local or authenticated storage, mount the workspace and manage saves.                             |
| Planning            | [Model](src/redesign/model.js), [planning](src/redesign/planning.js), [controller](src/redesign/controller.js)                    | Migrate workspace data and share one model across Dashboard, Calendar, Boards and Projects.              |
| Persistence         | [Device cache](src/redesign/cache.js), [restore](src/redesign/restore.js), [cloud](src/redesign/cloud.js)                         | Protect pending edits, validate local imports and detect stale cloud revisions.                          |
| Optional operations | [Inbox](src/redesign/inbox.js), [approval screen](src/approval/ApprovalScreen.jsx), [database scripts](candidates/task-approval/) | Review incoming notes and apply narrowly scoped, authorized changes.                                     |
| External adapter    | Separately operated by the integrator                                                                                             | Authenticate the sender, interpret the channel, keep credentials outside the client and handle delivery. |

## How a change reaches the workspace

With no Supabase settings, the app opens the workspace and stores changes locally. Cloud mode requires a signed-in account. The device cache keeps pending edits. A cloud write checks the workspace revision. On a conflict, preserve the draft and reconcile the newer state. The client refreshes a clean workspace on focus or polling.

External requests pass through optional database operations. Reading a project, inserting a note and proposing a task are distinct capabilities. A note insertion advances the same workspace revision as a browser edit. An outstanding proposal based on an older revision needs fresh review.

## Where to contribute

- Keep reusable behavior and data validation here. Keep channel parsing, sender verification, speech processing, model decisions, notification scheduling and external delivery in the adapter.
- Use [the integration contract](INTEGRATIONS.md) for new senders. An ordinary local installation must still build and open with no adapter or cloud variables. Test old backups, mixed capture sources and the disabled path.
- The older reducer and components remain for legacy coverage. Start new workspace changes in `src/redesign`.
- The [portfolio site](showcase/) has its own static publishing path. No app build, account or production connection is required to view it.
