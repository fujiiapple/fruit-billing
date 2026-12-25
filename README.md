# Gupta Fruit Center billing

A mobile-first billing application built with Next.js, Elysia, Bun, TypeScript and PostgreSQL. The original HTML prototype remains in the project for reference.

## Run locally

Requirements are Bun 1.4.2 or newer, Node.js 22.18 or newer for Next.js, and PostgreSQL 13 or newer.

1. Run `bun install --frozen-lockfile`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL` to your existing PostgreSQL database. If you change the API port, update `API_ORIGIN` to match.
3. Run `bun run db:migrate` to create or update the tables and starter fruit catalog.
4. Run `bun run dev` and open http://127.0.0.1:3000.

The Elysia API runs on Bun at port 4000 by default. Next.js runs on Node.js and forwards `/api` requests to it. For a production build, run `bun run build` followed by `bun run start`. Build again after changing the API origin. To run only the API, use `bun run --cwd apps/api dev`.

## Billing

- Open **Fruits** to browse or add generic fruits. Common fruits appear first. Use **All fruits** or search to find the rest. Photos are resized before saving.
- The catalog contains 123 generic fruits. Alternate names are searchable, and duplicate catalog entries are hidden without removing historical invoice references.
- Open **New bill**, enter a customer or tap **Walk-in customer**, and select fruits from the three-row horizontal catalog. The catalog shows each fruit once. Search also finds alternate names and existing varieties.
- Tap **Next** to choose each fruit’s category and enter quantity and rate. Manage special categories in **Fruits → Edit fruit → Categories**. The bill dropdown only selects existing categories. Use **Another category** to bill a second variety of the same fruit. Use **Add more** or **Back to fruits** to return to the catalog.
- Press Enter to move from customer to fruit search, from quantity to rate, and from rate to the next item or save. The **Next item** button also works on phone keyboards without an Enter key.
- An unfinished bill is kept in the current browser tab so refreshing the page can resume it.
- Save the bill to open its invoice. The invoice shows the date and time in IST, including seconds. Download, share the PDF on supported mobile browsers, or print it. PDF filenames include the customer name and bill ID. Rows are numbered, and the bottom left shows the total number of line items. Regular uses the generic fruit name; a special category uses its own name.
- Use **Bills** to search by customer or RS number. **Reports** supports preset and custom date ranges.
- Open the shop icon to edit the shop details and draw a signature. Existing invoices retain their original shop and fruit details.

New bill numbers use a yearly counter, such as `RS27000001` and `RS27000002` in 2027. The counter resets each January in Asia/Kolkata. Older `RS-000001` bills keep their original numbers. Amounts use paise with half-up rounding per line.

## Tests

Run `bun test` for billing calculations, Elysia routing, SQL operations using an in-memory PostgreSQL-compatible engine, and PDF tests. Run `bun run typecheck` for frontend and backend types and `bun run build` for the frontend build.

For the optional real PostgreSQL concurrency test, set `TEST_DATABASE_URL` to a dedicated disposable test database before running `bun run test`. The test creates and removes its own temporary schema.

## Sign-in status

Password-based sign-in and bootstrapped accounts are not implemented. The app currently runs locally without user sign-in. Do not expose it as a public or shared service until account access is implemented.

## Project layout

- `apps/web` — mobile Next.js screens
- `apps/api` — Elysia TypeScript API on Bun, SQL repository, migrations and PDF generation
- `packages/shared` — shared billing calculations and formatting
- `docs/api.md` — API contract
