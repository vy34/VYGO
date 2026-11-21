# Electronic invoice workflow retired

The user requested removal of both electronic invoices and reference invoices on 2026-11-19. The preparation implementation described in the earlier version of this document has been withdrawn.

- Invoice creation buttons, preparation tabs, provider interfaces/services and invoice reconciliation panels are removed from the active frontend.
- Existing invoice editor bookmarks return to the transaction list.
- Public sales APIs reject invoice/credit creation, edits, new invoice-based payments and invoice allocations with HTTP 410 (`INVOICE_WORKFLOW_RETIRED`). Electronic preparation endpoints also return 410.
- Historical invoice and payment records, models, migration history and balance calculations remain for compatibility. No database rows or applied migrations were deleted.
- Current payment and completion flows use the order, delivery and confirmed funds directly.

Verification: SQL Server sales workflow tests, invoice retirement API tests, TypeScript checks and `scripts/invoice-retirement-browser-smoke.mjs` (mock HTTP, desktop/mobile layouts). No background API is started by these checks.
