# Studio design system (starters + AI panel)

- Primary `#5B4AF7`, dark primary `#3E32B8`, soft primary `#EDE9FE`.
- Ink `#111827`, muted `#6B7280`, surface `#F6F7FB`, white cards.
- Accents: mint `#10B981`, amber `#F59E0B`.
- 8dp spacing rhythm; card radius 18, button radius 14; card shadow `0 6 18 #1E1B4B1A`.
- Screens: indigo rounded header (kicker / 28px title / 13px subtitle), scrollable padded body, section titles at 18px/700, cards with 14-16px text.
- Buttons: filled primary for one CTA per screen; soft text buttons for secondary actions.
- Lists and grids always show seeded sample data; empty states are explicit.
- Reuse helpers in `src/core/document/starter-templates.ts`; never hand-write a one-off screen when a builder exists.
