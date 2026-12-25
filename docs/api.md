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
| GET | /api/bills | q?, from?, to?, limit?, offset? | { items, total } |
| POST | /api/bills | customer, requestId, items: [{ fruitId, quantity, unit, rate }] | Invoice (201) |
| GET | /api/bills/:id | — | Invoice with items and shop snapshot |
| GET | /api/bills/:id/pdf | — | PDF download |
| GET | /api/reports/sales | from, to (YYYY-MM-DD) | Totals, daily sales, fruit and customer summaries |

Fruit IDs are UUIDs. Bill IDs have the form RS-000001. Quantities accept up to three decimal places and rates up to two, preferably as strings. Amounts are calculated by the server in paise, rounded half-up per line. Returned monetary fields are decimal strings in rupees. Bill dates and report boundaries use Asia/Kolkata. Date ranges are inclusive. An invoice is immutable once issued.

Supply a new UUID requestId for each new bill. Reuse it when retrying the same submission after a connection failure.

Fruit responses include categoryId, categoryName, categoryAliases and categoryCommon. The category group represents the generic fruit. Other fruit records in that group represent selectable varieties. A category is created when its name is first used. An omitted category defaults to the item name on creation and remains unchanged on edit. Duplicate items in a category return 409. New invoice items retain the category name at issue time.

The fruit editor saves the generic fruit and its submitted categories in one transaction. Supply the group ID to edit an existing fruit and a category ID to update an existing variety. Omitted category IDs create varieties. Categories omitted from the request remain unchanged except for their inherited unit. All varieties use the generic fruit’s unit. Invalid or conflicting changes fail the entire save. Bill items must use the current inherited unit or the API returns 409. Previously issued bills retain their original units.
