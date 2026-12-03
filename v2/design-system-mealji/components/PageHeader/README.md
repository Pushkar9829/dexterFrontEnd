# PageHeader

PageHeader is the top row of every page: breadcrumbs, title, status meta and actions. Source: `PageHeader` in `src/components/ui.jsx`.

**Props**: `title`, `breadcrumbs` ([{ label, to }]; items without `to` are dropped), `meta` (badges after the title; neutral ones turn brand here), `actions` (buttons, right-aligned, wrapping under the title on phones), `singleLine` (keeps title and actions on one row from 1024px).

- One per page, before anything else. The title is the noun the page manages ("Orders", "MealJi Sector 65").
- Put the page's one primary button last in `actions`.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
