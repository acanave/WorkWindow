# WorkWindow architecture

The default installation runs in a browser. A cloud deployment adds shared persistence across an owner's devices.

| Layer        | Entry points                                                                                                   | Responsibility                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Application  | [App](src/App.jsx), [Workspace](src/redesign/Workspace.jsx)                                                    | Choose local or authenticated storage, mount the workspace and manage saves.                |
| Planning     | [Model](src/redesign/model.js), [planning](src/redesign/planning.js), [controller](src/redesign/controller.js) | Migrate workspace data and share one model across Dashboard, Calendar, Boards and Projects. |
| Persistence  | [Device cache](src/redesign/cache.js), [restore](src/redesign/restore.js), [cloud](src/redesign/cloud.js)      | Protect pending edits, validate local imports and detect stale cloud revisions.             |
| Sticky inbox | [Inbox](src/redesign/inbox.js)                                                                                 | Review, keep, dismiss or convert notes already in the workspace.                            |

## Repository boundary

| Location                    | Responsibility                                                                                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WorkWindow                  | The planner, its browser storage and backups, optional sign-in and workspace sync, and their tests.                                                         |
| [Showcase](showcase/)       | Static illustrations of a personal workflow using fictional examples. It makes no requests to the assistant or workspace.                                   |
| Private OpenClaw repository | All assistant functionality, including channel handling, the signed-in task decision flow, broker SQL, grants, receipts, simulations, tests and operations. |

A standalone build never needs the assistant repository, a bot token, an integration schema or a deployment flag. Version 4 backups can contain an older source label on a sticky. It is display metadata and cannot authorize a write or contact another service.

## How a change reaches the workspace

With no Supabase settings, the app opens the workspace and stores changes locally. Cloud mode requires a signed-in account. The device cache keeps pending edits. A cloud write checks the workspace revision. On a conflict, preserve the draft and reconcile the newer state. The client refreshes a clean workspace on focus or polling.

## Where to contribute

- Keep cloud access policies and workspace revision checks with the product. Test both local use and cloud conflicts.
- Keep assistant setup, proposal routes, migrations and runtime wiring in OpenClaw. A case study can describe the outcome without shipping the implementation.
- The older reducer and components remain for legacy coverage. Start new workspace changes in `src/redesign`.
- The [portfolio site](showcase/) has its own static publishing path. No app build, account or production connection is required to view it.
