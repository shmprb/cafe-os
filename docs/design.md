# Design

Maître uses [Astryx](https://github.com/meta/astryx), Meta's open source design system, end to end: its components, its layout rules and its default `neutral` theme. On top of it sits one signature, the silver serving dome, described under Signature. Every control still comes from Astryx.

## Setup

- `app/layers.css` fixes the cascade order, `app/globals.css` loads Astryx, `app/providers.tsx` supplies the theme and routes links through Next.js.
- Look things up before writing: `npm run astryx -- component Button`, `npm run astryx -- docs layout`, `npm run astryx -- template --list`.
- Shared pieces: `components/layout/page.tsx` (`Page`, `PageHeader`, `PageSection`), `components/layout/workspace-shell.tsx`, `components/loyalty/ui.tsx`. `app/protected/owner/page.tsx` is the example screen.

## Width

- Every screen sits in `Page`. Use `width="work"` for boards and tables and `width="record"` for one record, a form or anything a customer sees. No screen sets its own page width.
- A block decides its layout from the room it has, never from the window. In CSS ask the page box, `@container page (...)`. In a component use `useNarrow(minimum)` from `components/layout/width.ts`. `Rows` shows a whole table when its columns fit and whole stacked rows when they do not.
- Names, labels, amounts and receipt numbers are never cut. A name may wrap. An amount may not.

## Data and requests

- Read anything that changes with `useLive` from `lib/live.ts`. It runs one check at a time, drops late answers, keeps the last good data on screen, rests while the page is hidden, slows down while checks fail and stops when access ends. Do not write a timer for this.
- Send with `call` from `lib/api.ts`. It always ends. Anything that creates a record uses `callOnce` with a request id, so a repeat after a lost reply cannot create a second record. Orders, which nobody may change while their outcome is unknown, take the id from `useRequestId`. Forms that add something an owner can edit later use `editor.add.save`, which settles the first try and then saves what was changed since. The database refuses an add without an id.
- Decide what to do from `meaningOf(failure)`, never from the words of an error. `unknown` means the change may have been saved: keep everything the person entered, say so, and only allow the same thing to be sent again.
- The words for a refusal live in `lib/failures.ts`. No database wording reaches a screen.
- When a sign-in ends or a second step is due, the notice in `components/auth/sign-in-notice.tsx` says it once for the whole app. Screens do not word it again.
- Ask who the visitor is with `whoIs` or `visitor` from `lib/supabase/who.ts`. An unreachable sign-in service is not the same as being signed out.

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

Astryx inputs are controlled and do not use the browser's own `required`, `pattern` or `maxLength` checks. Keep every limit the server expects: validate on submit, show the problem on the field with `status={{ type: "error", message }}`, move focus to the first wrong field, and cap length in `onChange` with `limit()`. Phone numbers, email addresses, money and codes each have one rule, in `lib/validation/`. Give every form an `action` or an `onSubmit` so nothing typed ends up in the address bar.

When a control that has the focus goes away, focus moves to what comes next. Use `useStepFocus` from `components/layout/step-focus.ts`.

## Words

- Say what it is and what happens next. Short sentences, sentence case, no exclamation marks.
- Buttons name the action: "Save reward", not "Submit".
- Errors say what went wrong and what to do.
- The product is for restaurants of every kind. Say "restaurant", and use dishes from no single cuisine in examples.
- Never describe the interface itself, and never sell inside the product.

## Signature

- **The dome.** It lifts when a reward is given, and once when a restaurant finishes its setup. Half lifted means a reward is still unsettled. Nothing else moves it. The live 3D version (`web/features/commerce/stage/`) belongs to the public page; it loads after the page is usable, draws only while something moves, and its steam ends after a few seconds. A picture stays in its place where WebGL is missing, or when less motion, less data or a slow connection is reported. App screens use the flat `Dome` from `components/layout/brand.tsx`.
- **The dark stage.** Black stone and silver light, through Astryx's own `MediaTheme mode="dark"`. Use it for one moment on a page, not as a page background.
- **The frame.** The workspace sidebar, phone top bar and phone bottom bar are the same black stone (`components/layout/frame.module.css`). The daily screens stay in the bottom bar on phones.
- **Screens look like the thing they manage.** Orders are kitchen tickets on a rail, a receipt is a till receipt, the menu is a printed menu, outlets are shop signs, staff are name badges. Lists people scan all day, such as customers and transactions, stay plain tables.
- **Food pictures** in `web/public/landing/` are rendered from `stage/objects.ts`. Keep them free of any one cuisine.
- **Colour** is black, white and silver. The only other colours are Astryx's status colours and the food itself.
- **The screen follows the code.** No control without an action, no state without a screen, no claim the product does not back.
