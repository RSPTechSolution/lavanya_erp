# Aurora Forge theme, with a one-click switch back — design

## Why

The client liked sample **A · Aurora Forge** from the theme canvas. It should
look richer without any risk: an admin must be able to go back to today's
look (Forge Night) in one click.

## Goals

- A second theme, **Aurora Forge**:
  - near-black ground with a slow orange → pink → violet aurora glow;
  - glass sidebar;
  - gradient primary buttons, active nav item, active page number, tabs and the bulk bar;
  - cards that glow softly on hover;
  - Sora for headings and JetBrains Mono for numbers.
- A **Theme** section on the Settings page (Admin only).
  - It shows two cards: *Forge Night (classic)* and *Aurora Forge*.
  - One click on a card switches the whole site, for everyone.
- Forge Night stays exactly as it is today and stays the default, so an update
  changes nothing until the admin switches.

## Non-goals

- A theme for each user.
- Light themes.
- Changes to PDF, Excel or print output.
- Any change to what pages do.

## Anti-goals

Any of these would make the work a failure:

- changing one pixel of Forge Night;
- a broken page in either theme;
- motion for people who ask for reduced motion.

## Approach (chosen)

- The theme is kept in the existing `Setting` table, key `ui.theme`, with the
  values `forge` and `aurora`. Anything else reads as `forge`. No migration is needed.
- The root layout writes `data-theme` on `<html>`.
- All Aurora CSS lives in its own file, `src/app/theme-aurora.css`.
  - Every rule is scoped to `html[data-theme="aurora"]`.
  - The file overrides the CSS variables first, then the few hard-coded colours.
  - So switching back to Forge simply turns the whole file off.
- The aurora glow is drawn by `body::before` and `body::after`, so no
  component markup changes.
- Settings gets a separate form whose two cards are submit buttons
  (`name="ui.theme"`).
  - The action saves the setting and writes an audit entry.
  - It then revalidates the whole layout.

## Other approaches considered

- **Rewriting globals.css into the new look, with the old look kept as the switch target.**
  Rejected: Forge Night would then be the copy, and the risk to it grows.
- **A cookie for each user.** Not asked for. The client-facing look should be
  one decision made by the admin.

## Left to the builder

- Exact shades, as long as text keeps 4.5:1 contrast.
- The drift speed of the glow, which should stay slow.
