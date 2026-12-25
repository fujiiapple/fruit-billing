# Billing API

The Next.js app forwards /api/* to the Elysia service running on Bun. Responses are JSON unless noted. Errors have the shape `{ "error": "message" }`.

| Method | Path | Body or query | Result |
| --- | --- | --- | --- |
| GET | /api/health | — | Service status |
| GET | /api/fruits | — | Fruit array |
| POST | /api/fruits | name, unit, categoryName?, photo? | Created fruit (201) |
| PATCH | /api/fruits/:id | name, unit, categoryName?, photo? | Updated fruit |
| PATCH | /api/fruit-categories/:id | name, unit, isCommon?, photo? | Updated generic fruit |
| POST | /api/fruit-editor | id?, name, unit, isCommon?, photo?, categories: [{ id?, name }] | Saved generic fruit (201) |
| GET | /api/shop | — | Shop details |
| PATCH | /api/shop | name, vendor, address, phone, signature | Updated shop |
| GET | /api/bills | q?, from?, to?, status? (all, active, archived), limit?, offset? | { items, total } |
| POST | /api/bills | customer, requestId, items: [{ fruitId, quantity, unit, rate }] | Invoice (201) |
| GET | /api/bills/:id | — | Invoice with items and shop snapshot |
| GET | /api/bills/:id/pdf | action? (download or share) | PDF with original bill creation time and, when requested, action time |
| PATCH | /api/bills/:id/archive | archived (boolean) | Updated invoice |
| GET | /api/reports/sales | from and to (YYYY-MM-DD), or period (today, 7days, 30days, all); includeArchived? (true, false) | Totals, daily sales and bill counts, fruit and customer summaries |

Fruit IDs are UUIDs. New bill IDs use `RS` + two-digit year + six-digit yearly counter, for example `RS27000001`. Legacy IDs such as `RS-000001` remain valid. Quantities accept up to three decimal places and rates up to two, preferably as strings. Amounts are calculated by the server in paise, rounded half-up per line. Returned monetary fields are decimal strings in rupees. Bill dates and report boundaries use Asia/Kolkata. Date ranges are inclusive. An invoice is immutable once issued.

Supply a new UUID requestId for each new bill. Reuse it when retrying the same submission after a connection failure.

Every PDF shows the original bill creation timestamp in IST. The optional PDF action adds a download or share timestamp using the server time when the file is prepared. Sharing through the device share sheet does not confirm delivery to a recipient.

Archiving is reversible and preserves the invoice. Bill summaries include `archivedAt`, which is null for active bills. The list defaults to `all` for existing callers. Set `status=active` or `status=archived` for the two bill sections. Repeating the same archive action is safe.

Report presets use the server's Asia/Kolkata business date. The 7-day and 30-day ranges include today. The all-time preset ends today. Daily entries include `bills` and `total`. Reports include active invoices by default. Set `includeArchived=true` to include archived invoices in every total and breakdown.

Fruit responses include categoryId, categoryName, categoryAliases and categoryCommon. The category group represents the generic fruit. Other fruit records in that group represent selectable varieties. A category is created when its name is first used. An omitted category defaults to the item name on creation and remains unchanged on edit. Duplicate items in a category return 409. New invoice items retain the category name at issue time.

The fruit editor saves the generic fruit and its submitted categories in one transaction. Supply the group ID to edit an existing fruit and a category ID to update an existing variety. Omitted category IDs create varieties. Categories omitted from the request remain unchanged except for their inherited unit. All varieties use the generic fruit’s default unit. Invalid or conflicting changes fail the entire save. Each bill item can use any supported selling unit (kg, dozen, piece or box). The entered quantity and rate are interpreted in that unit. Previously issued bills retain their original units.
