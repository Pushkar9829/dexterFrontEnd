# Dexter India · Operator CRM: Frontend

React 19, TypeScript, Vite, Tailwind CSS v4. One app: the office console and the franchisee phone app (`/mobile`).

## Run

```bash
npm install
npm run dev        # http://localhost:5320, /api goes to the backend on port 4310
npm run build      # type check + build, output in dist/
```

Copy `.env.example` to `.env.local` first. `VITE_API_URL` is the address of the backend; without it the app shows demo data where there is some, and a note on pages that need the backend.

| Command | What it does |
|---|---|
| `npm run typecheck` | checks the types |
| `npm run lint` | finds likely mistakes |
| `npm run format` | formats every file the same way (Prettier); run it before a commit |

## Folders

```
src/
  App.tsx, main.tsx   start of the app and its addresses
  routes/             old addresses and where they lead now, the phone app addresses
  shell/              menu, header, page access
  modules/            one folder per section; its routes.tsx lists the pages
    account  admin  closure  finance  franchise  legal  operations  payouts
    people  reports  service  setup  sites  workflow
    common            parts used by several sections (file viewer, audit trail)
    franchiseApp      Sumit's franchise app (/franchise-app)
  pages/              pages outside the sections: sign-in, dashboard, my work, notifications
  mobile/             franchisee phone app (/mobile), also packed into the Android app
  ds/                 shared UI pieces: buttons, tables, forms, popups, list bar
  components/ui/      older UI pieces, only for screens not yet moved to ds/
  data/               data stores and API calls
  lib/                API client, sign-in, access rules, dates and money, small helpers
docs/                 design rules, module notes, phone app references
```

## Rules

- Import with `@/…` (= `src/…`); inside the same folder use `./…`.
- Before writing a UI piece or a helper, look in `ds/` and `lib/`. Dates and money always go through `lib/format.ts`.
- The design rules are in `docs/ui-design-system.md`.
