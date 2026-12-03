# Icons

The console's 69 stroke icons, copied from `src/components/icons.jsx` (Lucide geometry on a 24px grid, inlined so the app has no icon dependency). In the app they are drawn with `stroke="currentColor"` at stroke width 1.75 (2 inside the logo); these files are fixed to `ink` (#0f172a) because an `<img>` cannot inherit colour. Sizes in use: 12–13 in badges and small buttons, 14–15 in buttons, inputs and nav, 18–20 in alerts, toasts and empty states. Add a new icon to `icons.jsx` in Lucide geometry rather than pulling in another set.
