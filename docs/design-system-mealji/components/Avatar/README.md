# Avatar

Avatar shows a person's initials in a tinted circle; PersonCell pairs it with their name and a second line. Source: `Avatar`, `PersonCell` in `src/components/ui.jsx`.

**Avatar props**: `name`, `size` (32). The tint is picked from the name, so a person keeps one colour. **PersonCell props**: `name`, `secondary` (phone or role), `to` (links the name).

- PersonCell is the first column of people tables; avatars are 26px there and in the sidebar's account menu.
- There are no photos: initials only.

The preview is a static rendition built from `components/bundle.css`; the live component is in the admin repository.
