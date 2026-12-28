<h1 align="center">
  <img src="docs/art/workwindow.svg" alt="WorkWindow — Make time before it’s due." width="100%" />
</h1>

<p align="center"><strong>An open-source planner for the work behind a deadline.</strong><br />
Capture a thought, see where it fits, and reserve the time to do it.</p>

<p align="center">
  <a href="#run-locally">Quick start</a> &nbsp; · &nbsp;
  <a href="#one-workspace-four-views">Product tour</a> &nbsp; · &nbsp;
  <a href="#built-with-workwindow">Case study</a> &nbsp; · &nbsp;
  <a href="LICENSE">MIT license</a>
</p>

## How a work window works

**“I need the volunteer schedule by Friday.”** That tells you when it’s due. Where will you find the hour to write it?

| By Friday                                         | Tuesday → Friday                                 | Wednesday, 2–3 p.m.                      |
| :------------------------------------------------ | :----------------------------------------------- | :--------------------------------------- |
| **Deadline** · When the schedule has to be ready. | **Work window** · The days you could work on it. | **Booking** · The hour you’ve set aside. |

Wednesday fills up? Move the booking to Thursday. The deadline stays put.

## Run locally

With **Node.js 24.x and npm**, you can open an empty workspace without an account, API key, database or assistant.

```bash
git clone https://github.com/acanave/WorkWindow.git
cd WorkWindow
npm ci
npm run dev
```

Open the local URL Vite prints. Leave Supabase settings unset to save in this browser.

> [!TIP]
> **Try it in five minutes.** Create a project and add a task due Friday. Estimate an hour, set your work window and book a block in Calendar. Log 20 minutes in **Time worked** to see the remaining effort change.

## One workspace, four views

Select any screenshot for a closer look. These examples use fictional data.

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Dashboard</h3>
      <a href="docs/screenshots/dashboard-overview.png"><img src="docs/screenshots/dashboard-overview.png" alt="Dashboard with the sticky inbox, today's schedule and project progress" width="100%" /></a>
      <p>Capture a thought and choose what deserves your attention today.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Calendar</h3>
      <a href="docs/screenshots/calendar-overview.png"><img src="docs/screenshots/calendar-overview.png" alt="Calendar with work windows and time blocks" width="100%" /></a>
      <p>See work windows across projects and book an open hour.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>Boards</h3>
      <a href="docs/screenshots/board-overview.png"><img src="docs/screenshots/board-overview.png" alt="Task board with project groups organized by status" width="100%" /></a>
      <p>Move tasks from Backlog to Done and spot what’s blocking progress.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Projects</h3>
      <a href="docs/screenshots/projects-overview.png"><img src="docs/screenshots/projects-overview.png" alt="Project view with next steps and saved notes" width="100%" /></a>
      <p>Review the next action, schedule, progress and notes in one place.</p>
    </td>
  </tr>
</table>

<details>
<summary><strong>How does WorkWindow suggest time?</strong></summary>

Calendar looks for openings from 8 a.m. to 9 p.m. local time over the next 30 days. You choose what to book and can also book overnight. For an hour of work with 20 minutes completed and 15 minutes booked ahead, 40 minutes remain and 25 still need a booking. [See how scheduling works](docs/scheduling-reliability.md).

</details>

<details>
<summary><strong>Where is my data? Can I sync devices?</strong></summary>

Local data stays in that browser profile for that site address. Use **Export backup** before clearing storage. To restore a version 4 JSON export, drop it onto an empty local dashboard and confirm. Keep exports private.

[Optional cloud sync](docs/cloud-setup.md) adds email sign-in and owner-scoped Postgres storage. Local workspaces do not migrate automatically. Connected workspaces cache pending edits and pause on conflicts so you can export a draft before reloading. Import is local only. See [Privacy](PRIVACY.md) and [Security](SECURITY.md).

</details>

<details>
<summary><strong>Can I use it on a phone or with a team?</strong></summary>

WorkWindow is designed for personal planning on desktop. Narrow screens support basic review. Reminders appear in the app. Background push, guaranteed offline sync and real-time collaboration are outside the current release.

</details>

## Built with WorkWindow

[![Engineering case study — From a message to a finished project](docs/art/case-study.svg)](https://acanave.github.io/WorkWindow/)

**“Can you get the volunteer schedule out by Friday?”**

I capture the request in Telegram, reserve an hour in WorkWindow on Wednesday and send the schedule on Friday. See how I connected a private OpenClaw assistant on AWS to help me plan the work. The standard app runs independently.

**[Explore the case study ↗](https://acanave.github.io/WorkWindow/)** · [View the source](showcase/)

### What belongs in this repository

WorkWindow is a standalone planner. You can run it locally or use its optional cloud sync without OpenClaw, Telegram or an AWS account. The [showcase](showcase/) illustrates one personal setup using fictional data.

The private OpenClaw repository owns the assistant implementation, including the Telegram adapter, task review screen, integration SQL, permissions, tests and deployment files. Keep public examples in the showcase and product changes in the planner. See the [repository boundary](ARCHITECTURE.md#repository-boundary).

## Contributing

Start with the [architecture](ARCHITECTURE.md) and [contributor guide](CONTRIBUTING.md). WorkWindow uses React and Vite. The app and portfolio site publish separately.

<details>
<summary><strong>Run the development checks</strong></summary>

```bash
npm run lint
npm run format:check
npm test
npm run build
npm run screenshots:install
npm run test:e2e
```

CI checks formatting, lint, unit tests, the build, browser behavior, accessibility and secret scanning. Use `npm run screenshots:capture` to regenerate the example images.

</details>

[Release history](https://github.com/acanave/WorkWindow/releases) · [Report an issue](https://github.com/acanave/WorkWindow/issues) · [MIT license](LICENSE)
