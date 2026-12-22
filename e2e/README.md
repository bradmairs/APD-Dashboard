# Browser and workflow tests

These run the real app (built API, built website, its own database) and check it the way people use it:

- `registers`: add, change and delete in every register, then values that can't be right.
- `workflows`: sign-in, roles, approvals, share links, locks, files, reports, templates.
- `pages`: every page as admin, member and viewer, light and dark, desktop and phone.
- `forms`: every "+ New…" form fills in and saves.
- `browser`: undo, search, downloads, being signed out part way through.
- `demo-data`: turning the demo data off and on.

They run on every pull request. To run them yourself you need Postgres with an empty database called `apd_e2e` (user and password `apd`), or set `E2E_DATABASE_URL`. **Never point it at the real database:** the tests add, change and delete records. It refuses a database without `e2e` or `test` in its name.

```bash
(cd backend && npm ci && npx prisma generate && npm run build)
(cd frontend && npm ci && npm run build)
cd e2e && npm ci && npx playwright install chromium && npm test
```
