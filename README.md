# Loop

A personal shopping list and recurring task manager, built as an installable, offline-first web app.

It can be used by multiple people who share a single login, so a change made on one device syncs to the other. It is designed for phones first.

The app is called **Loop**. The repository, the URL path and the router base are still called `standardshop`, its original name.

> **InstantDB is shutting down.** The app depends on [InstantDB](https://www.instantdb.com) for its database, sync, offline support and auth. Instant Cloud [shuts down on 31 August 2027](https://www.instantdb.com/essays/instant_team_joins_openai), and backups can be downloaded until 31 August 2028. See [What InstantDB provides](#what-instantdb-provides) for what a replacement has to cover.

## Features

### Shopping

- **Shopping list** (`/`): add items with quantities, reorder them by dragging, tick them off or delete them. Ticked items move to a collapsible "Checked Items" panel, where they can be unticked or cleared together.
- **Lock switch**: hides the quantity, reorder and delete controls, leaving a simple list to tick off in the shop.
- **Suggestions**: typing in the add box suggests previously used items. Adding a known name links to the existing item; a new name creates one.
- **Shopping history** (`/history`): every item that has been ticked off, with purchase count, last purchase, average interval and average quantity. Items can be renamed here to correct typos, and renaming one to an existing name merges the two.
- **Templates** (`/templates`, `/template/:templateId`): reusable lists of common items with quantities. The menu drawer lists every template with a button that adds all its items to the shopping list, which is how the weekly shop gets started.

Purchase dates are kept so that a recommendation feature can be built in future. An earlier version did not work well and was removed in commit `1ea6a0c`.

### Tasks

- **Tasks** (`/tasks`): tasks repeat every given number of days. A frequency of 0 means a one-off task.
- **Completing**: ticking a task records a completion. The tick stays for 10 minutes, and unticking it in that time undoes the completion. After that, completions are managed in the task's edit dialog, where their date and note can be changed or the completion deleted.
- **Filters**: Overdue (the default, which includes tasks due today), Frequent (under 7 days), Weekly (7–29), Monthly+ (30–364), Yearly+ (365 or more), One off, and All. The most urgent tasks come first.
- **Archive** (`/tasks-archive`): deleted tasks. Their completion checkbox is disabled.

A task's due date is counted from its last completion. A task that has never been completed has no due date, so it does not appear under Overdue.

## Tech stack

| Area | Choice |
| --- | --- |
| UI | React 19, TypeScript, Chakra UI 3 with a custom "neuomorphic" theme |
| Build | Vite, with `vite-plugin-pwa` for the service worker and manifest |
| Data, sync and auth | InstantDB (`@instantdb/react`) |
| Routing | React Router 7 |
| Local UI state | Zustand |
| Drag and drop | dnd-kit |
| Dates | date-fns |
| Hosting | GitHub Pages |

There is no backend in this repository. The browser talks directly to InstantDB.

## Project structure

```text
src/
├── Main.tsx              Entry point: Chakra and theme providers
├── instant.schema.ts     Database entities and links
├── instant.perms.ts      Database access rules
├── lib/db.ts             InstantDB client, the only place it is initialised
├── lib/itemName.ts       The rules for how item names are saved and matched
├── lib/pluralise.ts      "1 day", "2 days"
├── lib/usePendingNames.ts  Names of new items the server has not confirmed yet
├── theme/                Colour and shadow tokens, shared transitions
└── features/
    ├── app/              App shell, router, menu bar, connection indicator
    ├── auth/             Magic code login form and auth store
    ├── shopping-list/    Shopping list page and its data hooks
    ├── history/          History page, item renaming, item name suggestions
    ├── templates/        Template pages, drawer list and data hooks
    ├── tasks/            Task pages, edit dialog, due date logic and data hooks
    ├── components/       Shared UI, including the list used by both the
    │                     shopping list and the template editor
    └── hooks/            Generic hooks

e2e/
├── *.spec.ts             Tests, one file per area of the app
└── support/              Fake database, test data and device actions
```

Conventions:

- Each feature has a `use*.ts` file holding its queries, its writes and the mapping from database records to app types. Components use those hooks rather than querying the database themselves.
- InstantDB also appears outside those files in `features/auth/useAuthStore.ts` (login), `features/app/App.tsx` (signed in/out wrappers) and `features/app/ConectionIndicator.tsx` (connection status).
- Pages put their title and controls in the top bar by passing a render function to `useMenuBarStore`.
- `@/` is an alias for `src/`.

## Data model

Defined in `src/instant.schema.ts`. Every record also links to an `owner`, the logged-in user.

| Entity | Purpose | Links |
| --- | --- | --- |
| `items` | A product, such as "milk". Shared by lists, templates and history | has many `shopListItems`, `templateItems` |
| `shopListItems` | One entry on the shopping list: quantity, order, `checkedAt` | belongs to an `item` |
| `templates` | A named template | has many `templateItems` |
| `templateItems` | One entry in a template: quantity, order | belongs to a `template` and an `item` |
| `tasks` | Title, description, `frequency` in days | has many `taskCompletions` |
| `taskCompletions` | When a task was done, with an optional note | belongs to a `task` |

Points to know:

- **Deletes are soft.** Deleting sets `deletedAt`, and the access rules block real deletes. `items` have no `deletedAt` and are never deleted.
- **There is no separate history table.** History is every `shopListItems` record with a `checkedAt` date, including those since cleared from the list. Removing those records would erase the history.
- **Items are matched by `nameAndUserId`**, a unique `name:userId` key. Names are trimmed and lowercased by `normaliseItemName` before saving, so "Milk" and "milk" are the same item. Renaming updates both `name` and this key.
- **Renaming to an existing name merges the two items.** All list, history and template entries move to the existing item. The old item stays in the database with no entries, because items cannot be deleted, and is left out of suggestions.
- **Access is per owner.** Users can only view, create and update their own records.

## What InstantDB provides

| Capability | How the app uses it |
| --- | --- |
| Database | Relational queries with nested links, and transactions with upsert by unique key |
| Live sync | `db.useQuery` re-renders when data changes on any device |
| Offline support | Data is cached on the device, and changes made offline are sent on reconnection |
| Auth | Emailed magic codes, with a persistent login |
| Access control | Rules in `src/instant.perms.ts` |

When a brand-new item is added offline, InstantDB does not link the entry to its item until the server replies. `usePendingNames` remembers the name on the device so that it still shows.

The service worker separately caches the app itself, so it opens without a connection.

InstantDB can export everything as a zip of JSON files:

```sh
npx instant-cli@latest backup download --latest
```

The export contains personal data, including email addresses, so never commit it.

## Development

Requires Node 22, the version used for deployment.

```sh
npm install
npm run dev
```

The app is then at `http://localhost:5173/standardshop/`.

**Local development uses the live database.** The InstantDB app ID is hardcoded in `src/lib/db.ts` and there is no separate development environment, so changes made locally while logged in affect real data.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the dev server, also reachable from other devices on the network |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | Lint with ESLint |
| `npm test` | Build the app and run the tests |
| `npm run test:ui` | Run the tests in a window where you can step through them |
| `npm run instant:login` | Log in to the InstantDB CLI |
| `npm run instant:push:schema` | Push `src/instant.schema.ts` to the live database |
| `npm run instant:push:perms` | Push `src/instant.perms.ts` to the live database |

The InstantDB CLI needs to know which app to use. Set `INSTANT_APP_ID` in a `.env` file (ignored by git) to the ID in `src/lib/db.ts`.

TypeScript is held at 6.0 because `typescript-eslint` does not support 7 yet. Everything else tracks the latest release.

## Tests

The tests use [Playwright](https://playwright.dev) to work through the built app in a phone-sized Chromium, as a person would. Install the browser once, then run them:

```sh
npx playwright install chromium
npm test
```

- **They never touch the live database.** Each test gets its own empty one in memory (`e2e/support/fakeInstant.ts`), and the test browser is blocked from reaching anything beyond this computer.
- **Tests describe what a person sees and does**, through the actions in `e2e/support/device.ts`. Moving to another database should mean replacing the fake and leaving most tests alone.
- **Every test also fails** if the app throws an error, or makes a change the database would turn down.
- **Controls are found by their accessible names**, so icon-only buttons need an `aria-label`.
- The clock is fixed at `NOW` in `e2e/support/seed.ts`. Use `device.setTime` to move it.

The fake enforces the InstantDB rules that have caught us out before, such as unique keys, but it does not cover everything. It has no real queries, so filtering on the server is untested, and it does not support the server-sent events that InstantDB falls back to when WebSockets are blocked. Test changes to the schema, access rules or complex writes against the real thing.

## Deployment

Every push to `main` lints and tests the app, then builds it and deploys it to GitHub Pages (`.github/workflows/deploy.yml`). If a check fails, nothing is deployed. Schema and permission changes are not part of this and must be pushed with the commands above.

The `/standardshop` path is set in both `vite.config.ts` (`base`) and `src/features/app/routes.ts` (`appBaseUrl`), and the two must match.
