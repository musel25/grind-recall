# Current Architecture and Development

This file describes the current app. The README describes setup and use. Older specs and implementation plans describe past decisions. They do not override current behavior or grant permission to deploy.

## Code Map

| Module                                         | Responsibility                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------------- |
| `src/catalog.ts`                               | Full catalog, account-specific active list, archive, and active progress counts.  |
| `src/model.ts`                                 | Attempts, Undo, breaks, morning study, and day/week adjustments.                  |
| `src/scheduler.ts`                             | Calendar arithmetic, FSRS ratings, review allocation, budgets, and today's queue. |
| `src/planning.ts`                              | Forecasts using the same scheduler and queue as actual study.                     |
| `src/storage.ts`                               | Backup validation, local persistence, stale-tab checks, and JSON export.          |
| `src/cloud.ts`                                 | Account snapshots, pending saves, mutation IDs, version conflicts, and recovery.  |
| `src/Account.tsx`                              | Login, migration, account notices, and the sync lifecycle.                        |
| `src/App.tsx`                                  | App state, navigation, persistence callbacks, settings, and the practice dialog.  |
| `src/TodayView.tsx`                            | Daily summary, queue, completed work, adjustments, and upcoming reviews.          |
| `src/StudySidebar.tsx`                         | Collapsible navigation and top progress summary.                                  |
| `src/ProblemList.tsx`                          | Active problem bank and archive.                                                  |
| `src/ProblemRow.tsx`, `src/ProblemSection.tsx` | Shared study rows and section controls.                                           |
| `src/Session.tsx`, `src/Settings.tsx`          | Practice ratings and plan settings.                                               |

## Catalog and Historical Data

The default active list has 75 Grind algorithm problems. An account with four practiced LeetCode extras has 79. The nine Applied AI exercises are deferred and retired, including practiced exercises and pending morning work. Previously practiced LeetCode extras remain active per account. All 72 Pybites exercises are deferred and retired, including practiced exercises and pending morning work. The importer preserves this archive policy. Pybites remains in the full catalog for backups and historical attempts. The sidebar has no courses view. Applied AI exercises remain available in the Archive. `scripts/import-cojudge.mjs` takes the archived content root and an optional second root for the native `applied-ai-nine` course. Pass both roots to refresh all 81 Cojudge records. A legacy one-root refresh preserves the existing nine AI records. Both refresh modes keep these records deferred and retired. Without a complete existing AI course, it stops before writing. It rejects missing or reordered native AI exercises. It preserves archived metadata and maps `studyMinutes / 2` to the catalog estimate, matching the scheduler’s 2× first-study multiplier.

The study curriculum can change during setup or in Settings. `settings.curriculum` accepts `python-next-steps` for 40 Cojudge exercises or `python-assessments` for two four-level Python assessments. An absent identifier selects Grind 75 for old accounts and backups. Each dedicated plan limits the active list to its own cards. Their metadata lives in `src/python-next-steps.json` and `src/python-assessments.json`. The archived-course importer leaves these files unchanged. The full catalog keeps all IDs for historical attempts and backup validation. Switching plans keeps attempts, cards, notes, and morning marks. Cojudge stores the assessment code and grading. Grind Recall schedules a review after the learner records a rating for the whole assessment. The assessment links require a Cojudge build with assessment routes.

The `grind-75-beginner` curriculum adds eight Cojudge exercises and six LeetCode exercises before the 75 Grind problems. The order in `src/catalog.ts` teaches a Python skill before its use in a harder exercise. The plan shares Cojudge IDs with Python Next Steps and Grind IDs with Grind 75. The full catalog retains these IDs for backups and history. The beginner plan increases Grind estimates by up to 50%, with a 105-minute limit for a first attempt. New beginner plans start at seven hours per week. New ratings use 95% desired retention in this curriculum and 90% in the other plans. Switching plans keeps FSRS memory. The usual review-window rules still apply.

Active reviewable exercises use FSRS. Old Python completions without ratings remain valid in the archive. No ratings or memory history are invented.

Use the active list for assignments, forecast completion, review-slot allocation, and progress percentages. Use the full catalog for historical attempts. Retired exercises can appear in valid backups or today's history. Their recorded time still counts toward actual practice time. Keep saved progress and notes intact.

## Dates, Budgets, and Forecasts

Store study days as `YYYY-MM-DD`. Use the selected study timezone to determine today. Calendar arithmetic uses UTC noon to avoid daylight-saving transitions.

Weekly budgets run Monday through Sunday. Prorate the first partial week from the plan start. Old weekly override keys apply to the calendar week containing the saved date. Journey week numbers count seven-day periods from the plan start. They are display labels, not budget boundaries.

Due reviews take priority and stay visible above budget. Add new problems in learning order until the ordered whole-problem total is closest to the remaining daily time. Prefer staying under the target on a tie. Include estimated completed work when reconstructing original daily candidates, then remove completed or skipped work. Do not silently refill those slots. The Today plan summary shows the finish date and today's target. Settings keeps the detailed forecast. Whole problems can put the assigned time above or below the target.

Today progress shows the count of today's saved active attempts, the remaining current queue, and all practiced minutes against the current Monday–Sunday goal. The top progress summary shows active problems with a first attempt out of the active total. Saving an attempt confirms today's new counts and the next review date; finishing due reviews or the current list gives a completion message. These are views of existing state and do not add saved fields.

An optional `planning.reviewWindow` stores inclusive start/end dates and a maximum review count per day. Today → Adjust time → Spread reviews moves active appointments from the backlog and the selected period into available dates. Completed active reviews count toward the limit. Excess work moves past the end date if necessary. Breaks are excluded. New ratings, including Again, respect this explicit limit; the usual next-day retry rule applies outside the period. Saving and day rollover rebalance overdue appointments. Forecasts apply the same rebalance. Only due dates and scheduled intervals change; attempts, notes, morning marks, and FSRS memory remain intact. Old backups without a review window retain the usual soft review target. The form can also clear daily time overrides for the selected dates so reviews and new problems share the automatic daily budget.

Optional `planning.days[date].reviews` holds manually added review IDs. The plus button beside an upcoming review adds that problem to today's queue without replacing new problems or automatic reviews. Saved manual reviews for future days remain valid and removable. A missed manual review remains due until completed or removed from Today. Adding or removing one does not change the FSRS due date or card. Manual reviews are extra work above the temporary automatic review limit. Break days do not show manual reviews. A manual review must be on or after the plan start date.

Automatic deadline forecasts keep at least the saved weekly time. Fewer or shorter reviews leave that time available for new problems. They can increase the budget when the deadline requires it. Settings preserves the budget unless the planning mode, start date, or end date changes. Those explicit plan changes recalculate the sufficient budget and can reduce it.

Forecasts clone saved state. They reuse the daily queue and scheduler and assume future Good ratings. Time mode estimates a finish date. Deadline mode stores an optional exact `settings.finishDate` and searches for a sufficient weekly budget and verifies it through that inclusive date with the same simulation. Legacy plans without this field use `startDate + weeks × 7 − 1`. Roadmap weeks round up for display without extending the saved finish date. Settings exposes either a finish date or a daily time budget. Completion means every active problem has a first attempt. Reviews continue afterward.

## Account Data

Local saves validate the snapshot before persistence. Cloud saves use server versions and mutation IDs. A stale device must not overwrite a newer server version. Conflict recovery retains a local copy before accepting server state. Remote updates wait while an editor is open.

Grind serves its main build from `/` at `grind-recall.musel.dev`. Nginx forwards same-origin `/api/grind/` and `/api/auth/logout` requests to the [Timer backend](https://github.com/musel25/timer), which stores the accounts and progress. The old `/grind/` URL on Timer redirects to the new site. The `/grind/recovery/` build stays on the Timer origin so it can read that browser's previous storage. The Planner service worker excludes these paths from its navigation fallback.

## Checks

| Command                                              | Purpose                                                                                                  |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm ci`                                             | Install locked app dependencies.                                                                         |
| `npm run check`                                      | Check formatting, app/tool types, unit tests, and the production build.                                  |
| `npm run format`                                     | Format maintained app files. Generated catalogs, historical docs, notebooks, and `output/` are excluded. |
| `npm run setup:browser`                              | Prepare the pinned Timer test backend and install Chromium.                                              |
| `npm run setup:browser -- --with-deps`               | Also install browser system dependencies on a supported Linux host.                                      |
| `npm run test:browser`                               | Run browser tests with test-owned API/Vite servers and databases.                                        |
| `npm run test:browser -- tests/browser/sync.spec.ts` | Run one browser test file.                                                                               |
| `npm run simulate`                                   | Print representative plan forecasts.                                                                     |

The tools TypeScript configuration includes tests, JavaScript and TypeScript scripts, and Vite/Playwright configuration. GitHub Actions runs local checks and browser tests in separate jobs. Live production checks are excluded from CI.

Each browser test gets a fresh API process and database. This resets the real process-local registration limits between tests. No production limiter is disabled. Servers bind to loopback on assigned ports. Teardown closes servers and removes temporary database files. Additional browser contexts use the `baseURL` fixture.

The Timer revision is pinned in `scripts/browser-config.mjs`. To update it, change the revision, rerun setup, and run the full browser suite. For local backend development, set `TIMER_REPO` to a prepared checkout. Setup does not modify that checkout. Use `CHROME_PATH` only to select a system browser instead of managed Chromium.

Fixture design follows the [Playwright fixture documentation](https://playwright.dev/docs/test-fixtures). Script checking uses TypeScript's [checkJs option](https://www.typescriptlang.org/tsconfig/checkJs.html).

## Deployment Checks

The deploy script rejects local changes. It fetches the configured upstream and requires its commit to match `HEAD`. A local commit, missing upstream, detached checkout, or newer remote commit stops deployment before dependency installation or upload. It runs `npm run check` before packaging the main build, recovery build, and nginx configuration. The deploy script checks the site, redirect, recovery build, and account routes. It restores the previous release and nginx configuration if a deployment check fails.

Deployment needs an explicit user request. The live account check creates temporary production accounts and removes those exact accounts over SSH. It is a separate authorized verification action.
