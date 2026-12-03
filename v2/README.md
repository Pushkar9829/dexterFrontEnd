# Dexter India console v2

The new operator console UI (MealJi Admin design system, Dexter colours, logo and auth flow).
It is built on top of the v1 app in this same repo.

- `~/…` is this folder's `src`.
- `@/…` is the v1 app's `../src`: data stores, API client, RBAC and auth are shared, not copied.

Screens that are not rebuilt yet are the v1 screens, mounted inside the v2 shell.

## Run locally
1. Install dependencies in both places: run `npm install` at the repo root (v1) and in `v2/`.
2. Copy `.env.example` to `.env.local` in `v2/`.
3. Start the backend (dexterBackend, branch `v2`) on :4310.
4. In `v2/`, run `npm run dev`. It serves on :5320 and proxies `/api` to :4310.

## Build
In `v2/`, run `npm run build`. The output goes to `v2/dist`.

Notes per module are in `modules/*.md`.
