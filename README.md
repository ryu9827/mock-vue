# Ticketure – Ticket Tier Selector

Vue 3 + TypeScript (`<script setup>`) component for an event detail page. It loads the ticket tiers for an `eventId`, lets the attendee pick quantities within the order limits, shows a live order summary and reserves the selection.

## Run

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # vue-tsc type-check + production build
```

- `src/components/TicketTierSelector.vue`: the component (one prop, `eventId`).
- `src/mockApi.ts`: mock `fetchTiers` / `reserve` with latency, random failures and `AbortSignal` support.
- `src/App.vue`: demo page only, with an event picker and a "Mock API settings" panel for the failure rates.

To see the stale-response guard, click **Jazz Night** (answers in ~2 s) and straight away **Tech Summit** (~0.5 s). Only Tech Summit's tiers are ever shown.

## Design decisions

- **Stale responses.** Every `loadTiers()` aborts the previous `AbortController` and starts a new one. The `signal` goes to `fetchTiers`, and the result is applied only if `signal.aborted` is still `false`. The abort cancels the work, and the check still matters when a client ignores the signal or a response is already in flight. `reserve()` takes no signal, so its result is checked against the same controller. Unmounting aborts too.
- **State as discriminated unions.** `tiersState` is `loading | error | ready` and `reservation` is `idle | pending | success | failed`, so impossible combinations (such as loading with tiers) cannot be expressed. "Empty" is a `ready` state with no tiers.
- **One place for the limits.** `limitFor(tier)` is `min(maxPerOrder, remaining, 8 - tickets picked in other tiers)`. It disables "+" and clamps in `setQuantity`, so the UI and the state cannot disagree.
- **Money in integer cents.** Subtotals and the total are summed as cents and formatted once with `Intl.NumberFormat`, which avoids floating-point drift.
- **Reservation flow.** The selection is locked while pending and after success, which prevents a double submit and keeps the summary as a receipt. On failure the selection stays, and the reason code and a readable message are shown; editing the selection clears the message. "Refresh availability" and "Reserve more tickets" reload the tiers, because the stock on screen is stale after `SOLD_OUT` or a successful reserve.
- **Accessibility.** Steppers have descriptive button labels and a live `<output>` for the quantity, failures use `role="alert"`, status messages use `role="status"`, and the container sets `aria-busy` while loading.
- **Mock that behaves like a server.** `reserve` rejects payloads that break the per-tier or total limits with `LIMIT_EXCEEDED` / `SOLD_OUT`, so a constraint bug in the component would surface as a failure.

## Assumptions

- Currency is USD, formatted as `en-US`; the contract has no currency field.
- Changing `eventId` resets the selection and the reservation state.
- `reserve` rejects with the reason string (`'SOLD_OUT' | 'LIMIT_EXCEEDED' | 'NETWORK'`). An `Error` message is read as the reason, anything else is shown as `UNKNOWN`.
- The 8-ticket limit is a constant exported from `mockApi.ts`, because the backend enforces it too.
- `remaining <= 0` counts as sold out, and tiers keep the order the API returns them in.
- `reserve` cannot be cancelled. If the event changes while a reservation is pending, the UI ignores the result even though a hold may exist on the server.

## AI usage

Built with GitHub Copilot in agent mode (Claude Sonnet 5.5), working from the exercise brief.

- **Used for:** scaffolding the Vite `vue-ts` project, drafting the component, mock API, demo page and this README, and scripting the browser checks.
- **Rejected or changed while drafting:**
  - A request-id counter for stale responses: replaced by `AbortController`, which also cancels the request.
  - `<input type="number">` for quantities: replaced by +/- buttons, so there is no free text to validate.
  - Automatic re-fetch after `SOLD_OUT`: replaced by an explicit "Refresh availability" action, so the failure message and the selection are not wiped silently.
  - Tests, ESLint and a UI library: left out of this version.
- **Verified by:**
  - `npm run build` (strict `vue-tsc` type-check and Vite build).
  - Scripted Playwright runs against the dev server: loading, empty, error and retry; per-tier, stock and total limits; summary totals; reserve pending, success and failure with all three reasons.
  - Race checks: Jazz Night then Tech Summit; Tech, Jazz, Tech, Jazz; a reserve in flight while switching events. I then removed the guards temporarily and re-ran the same scripts: stale Jazz Night tiers appeared under Tech Summit and a stale "Reserved" banner appeared on Jazz Night, so the checks can fail. The guards were restored afterwards.
  - The mock called directly for `LIMIT_EXCEEDED`, `SOLD_OUT` and abort behaviour.
  - Not done: screen-reader testing, other browsers, automated tests.

## Next steps

- Vitest tests with fake timers for the race and the limits.
- Re-fetch stock automatically after `SOLD_OUT`, and a countdown for the reservation hold.
- Currency and locale from the API, translated messages.
