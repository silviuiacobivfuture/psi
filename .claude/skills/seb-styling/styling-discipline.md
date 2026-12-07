# The styling discipline

THE authoritative statement of how anything a person sees is styled, in SEB and in every estate
repository built from it. Every estate receives this file as
`.claude/skills/seb-styling/styling-discipline.md` (refreshed by every release take); the Claude
skill `seb-styling` beside it points every session here before it touches a component, a page, a
stylesheet or a theme.

**The idea in one line.** SEB's design system (`@seb/ui`) is a plain, shadcn-like set of components
that wears whatever the estate's theme says. An estate's pages look like its chosen design PURELY
through its theme file and brand config; an application never hard-codes a look; the third-party
applications get the same look through SEB's painters.

Related: the token families and what an estate may set in each — [`docs/theme-contract.md`](theme-contract.md)
(colour, type with its display face, shape, elevation, surface finish (glass), glow, ground, frame,
density, motion; and the per-application scope); the theme file itself —
[`packages/ui/docs/estate-theme.md`](../packages/ui/docs/estate-theme.md); which application takes
what — [`docs/estate-theming.md`](estate-theming.md). Where those say what a token IS, they win; this
file says where styling may and may not be written.

## The rules

1. **Use SEB's components.** Every button, field, card, dialog (`Modal`), menu, sheet, table, tab,
   toast, badge, page header, data table … comes from `@seb/ui`. An application composes them; it
   never re-declares one (a local `Button`, `Card`, `Dialog`), never imports another UI kit
   (radix-ui, `@mui/*`, a shadcn `components/ui/` copy) in their place, and never forks one.
2. **A generic component that is missing goes into SEB.** If two screens could use it, it is
   generic: add it to `packages/ui` in SEB (see "Adding a component"), take the release, then use
   it. Never in an application, never in an estate package "for now". A component `@seb/ui` has
   that does not do what you need is changed in SEB, not wrapped into a second one.
3. **Every visual value is a token.** Colour only from the OKLCH token roles (`bg-primary`,
   `text-muted-foreground`, `border-edge`, `bg-destructive` …, or `var(--<role>)`); corners from
   `rounded-sm … rounded-xl` / `rounded-full`; elevation from `shadow-xs … shadow-lg` /
   `surface-raised`; faces from `font-sans` / `font-display` (headings) / `font-mono`; heights from
   `h-control-*`; spacing from the scale. Never a hex, `rgb()`, `hsl()`, `oklch()` literal, a named
   colour, a Tailwind palette class (`bg-blue-600`, `text-white`), an arbitrary `rounded-[7px]` /
   `shadow-[…]` / `font-['Inter']`, or a `font-family` in an application.
4. **The estate's look lives in exactly two places:** its theme file (`ESTATE_STYLESHEET`,
   `<BRAND_ASSETS_DIR>/estate.css`: surfaces, accent, faces, corner, elevation, and the other
   families the theme contract opens) and its brand config (`ESTATE_CONFIG`,
   `<BRAND_ASSETS_DIR>/estate.config.json`: names and marks), plus `estate/theme.env`'s background.
   Nothing else in an estate repository carries a look.
5. **One application's own look only through its `[data-app]` scope** in the estate's theme file
   (`.dark[data-app="<app>"] { … }`, `--brand-<app>-from/-to`); the application only writes its own
   `data-app`. An application's stylesheet never redefines a design-system token (`--primary: …`).
6. **Third-party applications only through SEB's painters.** Jitsi, OpenCloud, Kutt, the hub …
   are painted from the same theme at render, each through its own supported hook
   (`packages/ui/scripts/*-look.mjs`, `tools/bundle/app-looks.mjs`). Never a hand-made stylesheet,
   a patched image or a console setting per application in an estate. A new painter is added in SEB.
7. **Every string a person reads goes through `@seb/i18n`** (per-namespace bundles, `ro` the
   reference); a sentence that belongs to a screen is a prop of the component, never text inside it.
8. **The accessibility bar is WCAG 2.2 AA in every theme**: contrast is the theme's job and is
   measured (`estate-palette.mjs`, the text-roles scan), so an application that uses the roles
   inherits it; every control reachable and operable by keyboard with the visible `ring` focus;
   motion only through `Reveal` / `useMotionAllowed`, honouring `prefers-reduced-motion`; axe clean
   in light and dark.

## Do and don't

```tsx
// DON'T — a look written into the application
function Button(props) {                                   // local-primitive
  return <button className="bg-blue-600 text-white rounded-[6px]"   // palette-colour, raw-shape
    style={{ fontFamily: "Inter, sans-serif", boxShadow: "0 1px 2px #0003" }} {...props} />;
}                                                           // inline-style, font-family, raw-colour

// DO — SEB's component, worn in the estate's theme
import { Button } from "@seb/ui";
<Button variant="default">{m.save()}</Button>
```

```tsx
// DON'T                                         // DO
<div className="bg-[#f5f5f5] text-gray-700">     <div className="bg-muted text-muted-foreground">
<h2 style={{ fontFamily: "Georgia" }}>           <h2 className="font-display">
<span style={{ color: "red" }}>                  <span className="text-destructive">
import * as Dialog from "@radix-ui/react-dialog" import { Modal } from "@seb/ui"
```

```css
/* DON'T — apps/<app>/src/index.css */           /* DO — apps/<app>/src/index.css */
:root { --primary: oklch(0.6 0.2 250); }         @import "tailwindcss";
.title { font-family: "Inter"; color: #333; }    @import "@seb/ui/tokens.css";
.card  { border-radius: 6px; }                   @import "@seb/ui/sources.css";
                                                 @import "../../../<brand>/estate.css";

/* DO — the estate's theme file, <BRAND_ASSETS_DIR>/estate.css (the ONLY place) */
:where(:root):not(.dark) { --primary: oklch(0.55 0.18 250); }
:where(:root) { --radius: 0.25rem; --font-display: "Fraunces", Georgia, serif; }
.dark[data-app="ledger"] { --primary: oklch(0.72 0.14 160); }
```

An inline style may carry a token when the value is computed (a chart's series):
`style={{ background: \`var(--series-${i + 1})\` }}` is the theme's own; a literal never is.

## Adding a component to SEB

`packages/ui/docs/estate-theme.md`, "Adding a component to SEB", is the full procedure. In short:

- **Where.** A primitive in `packages/ui/src/primitives/` (re-exported by its `index.ts`); a
  pattern composing primitives in `packages/ui/src/patterns/` (exported from `src/index.ts`).
  Then regenerate the gate's list of component names: `node tools/style/design-system.mjs --write`
  (its `--check` refuses a stale list).
- **Only roles**, as rule 3 says; shadcn's shape (variants by `cva`, `className` merged with `cn`,
  `forwardRef`, Radix behaviour inside) is fine *inside* `@seb/ui`.
- **Words** from `@seb/i18n`; screen sentences as props.
- **The test bar.** Every state (empty, one, many, longest, loading, refused, disabled), mouse
  and keyboard (Tab order, Enter/Space, Escape, arrows where the pattern has them), axe WCAG 2.2 AA
  in both themes (`src/__tests__/a11y/`, Chromium paint checks in `src/__tests__/browser/`), its
  suite named in `suite-integrity.test.ts`. No mock of our own code, no markup snapshot.
- **Estates receive it** with the next SEB release they take, already in their theme.

## How it is enforced

Reading this is not the enforcement; these are, and each refuses by rule name with its fix:

| Where | What |
|-------|------|
| `pnpm style:check` (SEB: `ci/gates/styling.sh`; an estate: `.seb-bundle/ci/gates/styling.sh`), CI and pre-commit | `tools/style/style-check.mjs` over `apps/` and `packages/` (not the theme file, tests, generated files, SEB's `packages/ui`): `[raw-colour]` `[palette-colour]` `[inline-style]` `[font-family]` `[raw-shape]` `[token-override]` `[ui-import]` `[local-primitive]`. A baseline (`tools/style/baseline.json` in SEB, `estate/style-baseline.json` in an estate) records debt that already existed; it may only fall (`[baseline-slack]`, `[baseline-raise]`) |
| Claude Code, on every Write/Edit | `.claude/hooks/seb-style-guard.mjs` runs the same rules on the file as it would be and DENIES an edit that adds a finding |
| Claude Code, on any UI work | the `seb-styling` skill (`.claude/skills/seb-styling/SKILL.md`) and the pointer in `CLAUDE.md` |
| Every release take | `tools/estate/scaffold-owned.mjs` refreshes the skill, this file, the hook, the `CLAUDE.md` block, the pre-commit and CI blocks, the hook's settings entry and the `style:check` script from the release |

Never route around a refusal (a `style` prop to dodge a class rule, a string built at runtime to
dodge the scan, a component renamed to dodge `[local-primitive]`): fix the cause, or change the
design system in SEB.
