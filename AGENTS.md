# CodeCraftHub AI Agent Guide

## Project overview
- Simple Node.js Express API implementing a personal goal tracker.
- Data is stored in `courses.json` in the repository root.
- Main server entrypoint is `app.js`.
- The app listens on port `5000` and exposes JSON REST endpoints under `/api/courses`.

## Key conventions
- `target_date` uses snake_case and expects `YYYY-MM-DD`.
- `status` must be one of: `Not Started`, `In Progress`, `Completed`.
- `courses.json` is treated as the single persistent datastore for this app.
- The app uses only built-in Node APIs plus `express`.

## Useful files
- `app.js` — route definitions, validation rules, and storage logic.
- `package.json` — scripts and dependency metadata.
- `courses.json` — application data file (auto-created if missing).

## Recommended commands
- `npm install` — install dependencies.
- `npm start` or `npm run dev` — start the API server.

## Agent guidance
- Prefer small incremental changes in `app.js`; this project is not yet structured with separate layers.
- Do not add a database or new persistence mechanism unless explicitly requested.
- Preserve the existing JSON-backed storage approach and simple REST semantics.
- If editing API behavior, keep endpoints compatible with the current route contract.

## Notes for git-aware actions
- Use the repository root `c:\Users\Gyash\CodeCraftHub-1` as the working git path.
- There is no existing `.github` agent instruction file, so this `AGENTS.md` is the primary agent guide.
