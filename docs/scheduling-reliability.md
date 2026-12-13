# Scheduling and recovery

## Try a split booking

1. Build the standalone preview as described below, then open `dist/WorkWindow-Local.html` in a desktop browser. The local preview starts empty. Its storage depends on the browser and the file location. Export a backup before moving it.
2. Create a project, add a task, and give the task a one-hour estimate and a WorkWindow ending next Friday.
3. Book two separate 30-minute blocks inside the window. Select the same task for both. Check that Friday remains the only deadline and that Projects counts one hour.
4. Complete the task and use Undo. Both reservations should come back. Completing a task applies to the whole task, including its other blocks.
5. Try a block after the deadline. It can still be booked, but the project should report the remaining effort. The calendar warns when a task booking falls outside its own dates.

## Book any time, seven days a week

In Calendar or on the dashboard, enter any start time and a duration of 1 to 1,440 minutes. There are no work hours to configure. For example, book Saturday at 11:45 PM for 45 minutes. Saturday shows 15 minutes and Sunday shows 30 minutes on the same task. A conflict on either date prevents the whole booking. Durations follow the local calendar clock, including on daylight saving transition dates.

## Plan personal and professional tasks together

Calendar looks ahead 30 days and uses one **8 AM–9 PM** planning window in local time every day, including weekends. All projects and standalone tasks share that time. The 13 hours describe the largest possible opening. Existing bookings and time already elapsed reduce it. Leave room for meals and breaks by booking them like any other commitment.

After 9 PM the next suggested opening starts at 8 AM or later on the next eligible day. You can book outside the planning window at any time. Early, late and overnight bookings still count toward estimates within the applicable task and project dates. A shortfall means the remaining estimate does not fit in suggested hours before its deadline.

The planner skips blocked and completed tasks. It prioritizes the earliest effective deadline and respects task and project dates. Suggestions use gaps between bookings, in pieces of up to two hours. Expand the suggested time on a day and select a proposal to fill in the form. You can change it before choosing **Save time block**. Suggestions do not reserve time. The planner never moves a booking automatically.

## Track effort

Open a task in Boards or Projects, expand **Time worked**, choose **Add time**, enter the date and minutes, then **Save changes**. Edit a row or remove it to correct an entry. Split overnight logs between the dates you worked. The calendar counts logged minutes by date. Project totals include completed tasks.

For a 60-minute estimate with 20 minutes logged and 15 minutes booked ahead, 40 minutes remain and 25 minutes still need a booking. Elapsed bookings and completion never add time to your log. Reaching an estimate leaves the task open until you mark it done.

Only upcoming minutes inside both task and project dates cover an estimate. A task cannot transfer surplus minutes to another task. Missed time is available for replanning.

Existing named effort parts such as travel or setup survive changes to the overall estimate. The editor still creates a single Focus part for new windows. A dedicated breakdown editor is outside this change.

## Recovery

Drop one native version 4 WorkWindow JSON export onto an empty local dashboard. The app validates it and asks for confirmation. Import is disabled in a connected workspace. If there are already records, open the preview in a fresh browser profile. Navigation is reset on import. Keep the original file.

A failed cloud load can be retried without discarding unsynced work. If the saved revision has changed, export the draft before choosing to discard it. If another tab has pending edits or a different unfinished Quick Capture, export this tab’s edits before reloading. Keep edits in one tab. The cache checks for conflicting tab writes but cannot provide transactional coordination across tabs.

## Compatibility and verification

New sessions have a unique `bookingId`. The existing `events[].id` remains the task key used by the project review SQL. Older bookings remain selectable by their original ID. WorkWindow does not guess the owner of an old orphaned booking or reconstruct a missing deadline from its title. Project titles are still stored for existing consumers. New task assignments also carry a project ID.

Quick Capture drafts and view state stay on the device. Saved tasks and other workspace records still use revision-checked cloud writes in a configured build. The standalone build has no Supabase client or authentication and blocks network connections.

Run the existing lint, format, test, build and browser scripts with Node 24. Run `node scripts/build-local.mjs` after the regular build to regenerate the standalone preview. This command ignores environment files. The normal production build clears the dist directory.
