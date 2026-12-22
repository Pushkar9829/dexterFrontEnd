# Sidebar

Sidebar is the console's navigation: brand row, menu search, collapsible sections and the account menu. Source: `DeskFrame` and `Shell` in `src/components/Shell.jsx`; the kitchen console passes its own groups from `KitchenShell.jsx`.

**DeskFrame props**: `label` ("Platform console" or "Kitchen console"), `groups` ([{ title, icon, tile, links: [{ to, label, icon, end, permission, keywords }] }]), children (the page).

- 192px open. On desktop it starts as a 56px icon strip and opens on hover or keyboard focus, pushing the page over; the arrow pins it open (remembered per browser). On phones it is a drawer behind the menu button.
- "/" or Ctrl+K focuses the menu search; Enter opens the first match. Keywords let "rider" find Deliveries.
- Only the section holding the current page starts open. Links a role cannot use are not shown.
- Section tiles: Overview sky, Operations brand, MealJi Plus indigo, Money cyan, Growth pink, Access control violet, Configuration teal.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
