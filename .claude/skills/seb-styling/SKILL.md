---
name: seb-styling
description: The SEB styling discipline — MUST be read before any UI work in a SEB or estate repository: writing or changing a React/TSX component, page, screen, layout, form, dialog, table or email view; any className, Tailwind class, CSS/SCSS, inline style, colour, font, typeface, radius, shadow, spacing or dark mode; the estate's theme file (estate.css), brand config, data-app accents, @seb/ui (the design system), shadcn-style components, or how a third-party application (Jitsi, OpenCloud, Kutt, the hub, the sign-in) looks. Use it whenever a task says style, theme, look, brand, design, colour, font, component or UI.
---

# The SEB styling discipline

Read `styling-discipline.md` beside this file now (in SEB itself it is `docs/styling-discipline.md`);
it is the authoritative text and it wins over anything you remember. The token families and the
per-application scope are SEB's `docs/theme-contract.md`.

The rules, short:

1. **Components come from `@seb/ui`.** Never declare your own `Button`, `Card`, `Dialog`/`Modal`,
   `Input`, `Badge`, `Table`, `Tabs`, `Menu`, `Sheet` …; never import radix-ui, `@mui/*`, a shadcn
   `components/ui/` copy or another kit in their place; never fork one.
2. **A generic component that is missing is added to SEB** (`packages/ui`, with its tests: every
   state, keyboard, axe WCAG 2.2 AA in both themes), then used from the release. Not in an app.
3. **Every visual value is a token**: role classes (`bg-primary`, `text-muted-foreground`,
   `border-edge`, `bg-destructive`), `rounded-sm … rounded-xl`, `shadow-xs … shadow-lg`,
   `font-display` / `font-mono`, `h-control-*`, or `var(--<role>)`. NEVER a hex, `rgb()`/`hsl()`/
   `oklch()` literal, a named colour, a palette class (`bg-blue-600`, `text-white`), an arbitrary
   `rounded-[…]`/`shadow-[…]`/`font-[…]`, a `font-family`, or a style object with a literal colour,
   face, corner or shadow.
4. **The estate's look lives only in its theme file** (`ESTATE_STYLESHEET`,
   `<BRAND_ASSETS_DIR>/estate.css`) and its brand config (`estate.config.json`). One application's
   own accent only in that file's `.dark[data-app="<app>"]` block; an app stylesheet never
   redefines a token.
5. **Third-party applications only through SEB's painters** (`packages/ui/scripts/*-look.mjs`).
6. **Every user-facing string through `@seb/i18n`**; screen sentences are props.
7. **Accessibility**: WCAG 2.2 AA in light and dark, keyboard operable with the `ring` focus,
   motion through `Reveal` / `useMotionAllowed` (`prefers-reduced-motion`).

**Held, not just read.** A PreToolUse hook (`.claude/hooks/seb-style-guard.mjs`) denies a Write or
Edit that adds a finding, naming the rule (`[raw-colour]`, `[palette-colour]`, `[inline-style]`,
`[font-family]`, `[raw-shape]`, `[token-override]`, `[ui-import]`, `[local-primitive]`) and its
fix. Before you finish any UI change run the gate and show it green:

```bash
pnpm style:check
```

When it refuses, fix the cause the line names. Never route around it (a runtime-built string, a
renamed component, a style prop to dodge a class rule); if the design system cannot do what the
task needs, the change belongs in SEB's `packages/ui`, and you say so.
