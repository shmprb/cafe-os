# Design

Maître uses [Astryx](https://github.com/meta/astryx), Meta's open source design system, end to end: its components, its layout rules and its default `neutral` theme. On top of it sits one signature, the silver serving dome, described under Signature. Every control still comes from Astryx.

## Setup

- `app/layers.css` fixes the cascade order, `app/globals.css` loads Astryx, `app/providers.tsx` supplies the theme and routes links through Next.js.
- Look things up before writing: `npm run astryx -- component Button`, `npm run astryx -- docs layout`, `npm run astryx -- template --list`.
- Shared pieces: `components/layout/page.tsx` (`PageHeader`, `PageSection`), `components/layout/workspace-shell.tsx`, `components/loyalty/ui.tsx`. `app/protected/owner/page.tsx` is the example screen.

## Rules

1. Use the Astryx component for everything it covers. No raw `button`, `input`, `select`, `textarea`, `table`, `dialog` or hand-drawn card.
2. Lay out with `VStack`, `HStack`, `Grid`, `Section` and `Layout`, using their `gap` and `padding` steps. A CSS file is a last resort, for something Astryx has no answer to, and then only with Astryx tokens (`var(--color-*)`, `var(--spacing-*)`, `var(--radius-*)`). No Tailwind, no hex colours, no custom fonts.
3. Frame first: header, then sections. Records are rows (`Table`, `List`), never one card each. `Card` is for a self-contained figure or widget. Never put a card in a card.
4. One `primary` button per region. Destructive actions use `AlertDialog`.
5. Text uses `Text` and `Heading` with their types. Rank with weight and the secondary colour, not smaller text.
6. `Badge` is for a state from a fixed list. `Banner` is for a message about the page or section. `Toast` is for "saved".
7. Motion shows something that happened: a request sent, points moved, an order finished. Nothing loops for decoration, nothing delays the next action, and all of it stops under `prefers-reduced-motion`.
8. Icons come from `lucide-react` through `Icon`, only where they help someone find or tell apart a control. In a server component use a built-in name (`icon="check"`): component icons cannot cross to the client.

## Forms

Astryx inputs are controlled and do not use the browser's own `required`, `pattern` or `maxLength` checks. Keep every limit the server expects: validate on submit, show the problem on the field with `status={{ type: "error", message }}`, move focus to the first wrong field, and cap length in `onChange`.

## Words

- Say what it is and what happens next. Short sentences, sentence case, no exclamation marks.
- Buttons name the action: "Save reward", not "Submit".
- Errors say what went wrong and what to do.
- The product is for restaurants of every kind. Say "restaurant", and use dishes from no single cuisine in examples.
- Never describe the interface itself, and never sell inside the product.

## Signature

- **The dome.** It lifts when a reward is given, and once when a restaurant finishes its setup. Half lifted means a reward is still unsettled. Nothing else moves it. The live 3D version (`web/features/commerce/stage/`) belongs to the public page; it loads after the page is usable, draws only while something moves, and leaves a picture in place where WebGL is missing. App screens use the flat `Dome` from `components/layout/brand.tsx`.
- **The dark stage.** Black stone and silver light, through Astryx's own `MediaTheme mode="dark"`. Use it for one moment on a page, not as a page background.
- **The frame.** The workspace sidebar, phone top bar and phone bottom bar are the same black stone (`components/layout/frame.module.css`). The daily screens stay in the bottom bar on phones.
- **Screens look like the thing they manage.** Orders are kitchen tickets on a rail, a receipt is a till receipt, the menu is a printed menu, outlets are shop signs, staff are name badges. Lists people scan all day, such as customers and transactions, stay plain tables.
- **Food pictures** in `web/public/landing/` are rendered from `stage/objects.ts`. Keep them free of any one cuisine.
- **Colour** is black, white and silver. The only other colours are Astryx's status colours and the food itself.
- **The screen follows the code.** No control without an action, no state without a screen, no claim the product does not back.
