# Buyer and seller header notifications

The shared header now contains a VYGO green notification bell next to the workspace link. Notifications moved out of the commission page and workspace menu. The old buyer notification URL redirects to the buyer workspace with the bell open.

Supported interactions: unread badge, all/unread filters, mark one or all read, delete one, open the linked RFQ or sales document, outside click/Escape dismissal, error/retry state, and responsive desktop/mobile layout. Updates poll every 15 seconds while the page is visible and refresh on window focus and bell opening. Navigation uses the recipient's relationship to the document, including accounts with multiple roles.

RFQ submission, revision, messages, replies, refusal, cancellation and closure notify the counterparty. Existing sales event notifications include quotation publication, order placement/confirmation, changes, delivery/receipt, payment/refund, messages, attachments, issues and completion. Newly actionable cash/receipt/inspection/return documents also notify the counterparty. Private draft RFQs, quotations and unsubmitted buyer orders do not notify the other party.

Notice APIs enforce recipient ownership. New endpoints:

- `POST /api/v1/marketplace/operations/notices/read-all`
- `DELETE /api/v1/marketplace/operations/notices/{id}`

The read API excludes notifications aged 30 days or older. `NoticeRetentionService` physically deletes expired rows at startup and hourly, including unread notices, independently of user visits. No database migration is required. Restart the backend to load the new endpoints and hosted service.

Validation:

- Frontend production build.
- SQL Server integration/regression suite: `SalesWorkflowTests` and `RfqDocumentTests`, including new notification privacy, ownership, read/delete, expiration boundary, idempotency, counterparty delivery and workspace tests.
- `scripts/notifications-browser-smoke.mjs`: browser interaction checks using mocked APIs for both roles, persistence after reload, failed mutation/retry, navigation, keyboard dismissal, desktop and 360/390px layouts.
- Screenshots in `.local/notifications-{seller,buyer}-{desktop,mobile}.png`.

Browser checks use mocked API data; backend behavior is separately exercised against the SQL Server test database.
