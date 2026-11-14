# Supplier profile information and buyer confidence

The public supplier profile now shows a business identity panel and a buying summary before the profile tabs. Missing identity and purchasing details say “Not declared”; the app never invents company credentials, customers or capacity.

## Seller editing

Use `/seller/profile` and save the profile after editing:

- Identity: public tax ID, legal form, supply chain role, foundation year, public contact address, contact name/title, languages and business hours.
- Design: existing cover/gallery uploads, plus photo location/date and video context. Introduction videos remain in Identity.
- Supply: growing area/regions, harvest calendar, factory/warehouse locations, packaging and lead time; up to 16 product-group capacities with tons/month, season and individual lead time.
- Story: markets already served, customer segments and up to six case studies with delivery date and a public evidence link.
- Credentials: existing reviewed certificates and up to eight seller-supplied laboratory reports with laboratory, product/lot/parameters, test date and public report link.
- Trade: general minimum order, delivery, payment, sample policy, claims/returns, invoices and contracts. Product-specific MOQ and sample availability remain in the product editor.

Public links to case evidence and laboratory reports must be HTTP(S) URLs without embedded credentials. These links are not downloaded by the backend. Share only documents approved for public access, with private details redacted. Private onboarding originals are never published by these fields.

Existing `StorefrontJson` stores the additional content, so this change requires no database migration. Defaults preserve older stored JSON. Saving without a storefront still preserves existing storefront content. New identity suggestions from completed onboarding are returned to the editor only during the existing one-time prefill; publishing requires saving.

## Public provenance and certificates

- Target markets and markets already served use separate fields and labels.
- Business details, capacities and case studies are seller-declared. Laboratory reports explicitly say they have not been verified by VYGO.
- Existing trading activity comes from actual RFQs and bilateral fulfillment confirmations, separately from seller case studies.
- Public verified certificates now expose the issuer, number, scope and expiry from the latest qualifying Admin review, plus review date and effective verification deadline. They do not use a broader scope claimed in the submission. Only approved, unexpired L2 grants with current verified evidence qualify.
- Certificate scope does not automatically cover all products. Test reports apply only to the specified samples/lots and parameters.
- The update date is the profile update date, not an assertion that individual capacities were verified at that time.

## Buyer actions

The hero and Contact section provide “Request a quote” and “Request a sample”. Sample requests first select a published product whose seller enabled samples, with pagination, loading/retry and empty states. The existing API continues checking product ownership/publication and sample availability. Authentication, buyer onboarding, quota and request idempotency remain in force.

RFQs now collect delivery destination and required date, appended to the persisted request message. Buyers and sellers can read them in the existing conversation. A request does not create an order or payment obligation.

The product editor previews the exact entered price/currency/unit and explains that VND amounts are whole amounts, not thousands. Existing stored prices are not guessed or multiplied.

## Validation

- `npm run build` in `VYGO_FE`.
- Supplier integration tests, translation tests and `L2_RequiresAdminChecks_PreservesSnapshot_AndHidesInternalNotes`: 39 passing tests using a separate test database.
- `node scripts/supplier-trust-browser-smoke.mjs`: isolated API fixtures; identity, photo metadata, product-group capacities, case studies, reports, save/reload, unsafe-link rejection, source labels, sample selection/send, RFQ destination/date, Vietnamese/English, and 320/390/768/1440 px layouts.

The browser fixtures do not write real seller data. Restart the local backend to load the new contract and service behavior before using the expanded fields against the running API. Automatic English translation still requires the configured backend translation credentials.
