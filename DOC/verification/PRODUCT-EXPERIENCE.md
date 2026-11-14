# Product information, samples and reviews

The seller product editor and public product detail share Vietnamese/English content and the existing VYGO theme. Additional fields are optional so existing products remain usable.

Public product information uses four tabs with one visible panel at a time: supply information, quality/documents, ordering/delivery and reviews. Changing tabs replaces the content below the tab bar without scrolling to a section further down the page. URL hashes open the matching tab, arrow/Home/End keys navigate tabs, and review drafts remain intact when switching tabs.

- Up to four highlights, twenty named specifications, eight photos/videos and eight PDF documents per product.
- Gallery captions support Vietnamese/English and a lot code. Documents include issuer, document number, issue/expiry dates and scope. Public documents are explicitly seller-supplied; they do not change the supplier verification level.
- Preparation time, delivery location/terms, shipping fees, payment, non-conforming goods handling and sample policy support Vietnamese/English.
- English falls back to the original Vietnamese when a translation is absent.

## Media access

`POST /api/v1/seller/product-assets` accepts multipart `file` and `kind` (`image`, `video`, `document`). Images are decoded by the existing image processor, up to 5 MB; MP4 video is limited to 25 MB and checked for an MP4 container signature; PDF is limited to 10 MB and checked for its PDF signature. PDF/video checks do not establish document authenticity or validate every part of a media container.

Files are stored in a separate `product-assets` directory beneath the configured document storage root. A seller may attach only owned assets with matching types. Private onboarding documents cannot be attached directly as public product assets.

`GET /api/v1/seller/product-assets/{id}` previews owned assets. `GET /api/v1/products/{product}/assets/{asset}` serves only assets attached to that published product or its reviews, with the storefront also published. PDF files download as attachments. Other media support range requests. Both controllers disable response caching.

## Sample requests

The product sample button opens the RFQ form with `kind=Sample`. This kind is persisted and is part of the request fingerprint. The BE requires exactly one linked, published product from the selected supplier and `samplesAvailable=true`. Sample requests use the existing RFQ quota, authorization and idempotency rules. Sample quantity and costs must be confirmed by the parties.

## Completion and reviews

Closing an RFQ does not unlock reviews. The new `ConfirmFulfillment` action requires an explicit acknowledgement by each participant and an RFQ in `Responded` or `Closed`. The first confirmation retains the current state; the second transitions it to `Completed`. Row-version checks protect concurrent updates; the same participant cannot confirm twice.

`GET /api/v1/products/{id}/review-eligibility` returns completed purchase RFQs belonging to the authenticated buyer, linked to that exact product, with no existing review. Sample RFQs never qualify. Reviews represent completion acknowledged by the parties, not independent platform verification of payment or shipment.

`POST /api/v1/products/{id}/reviews` accepts a qualifying RFQ ID, three scores (quality, delivery, communication, each 1–5), a comment of 10–2000 characters and up to four owned photos. A unique database index enforces one review per product/RFQ. Buyer name comes from the RFQ, not submitted text. Review image uploads require eligibility first.

`GET /api/v1/products/{id}/reviews?page=1` returns six reviews per page and averages computed over all reviews for the product. Empty products have no invented rating. `POST /api/v1/products/{id}/reviews/{review}/reply` allows the product's seller to reply once; other suppliers and suspended suppliers cannot reply.

## Database migration

`20261111145455_AddProductExperience` adds `Products.ContentJson`, `Rfqs.Kind`, `ProductAssets` and `ProductReviews`, plus ownership relationships, score constraints, indexes and concurrency protection. Existing products receive `{}` and existing RFQs receive `Quotation`. Existing product updates which omit `content` preserve their stored additional content.

The migration has passed integration tests on isolated test databases and was applied successfully to the local `VYGO` database on 2026-11-11 after explicit user approval. For another environment, run from the repository root:

```powershell
dotnet ef database update --project VYGO_BE/VYGO.Infrastructure --startup-project VYGO_BE/VYGO_BE
```

Then restart the backend with the updated build. Do not expose the updated backend against the old schema.

## Verification

```powershell
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore --filter "FullyQualifiedName~CatalogTests|FullyQualifiedName~TradeTests"
cd VYGO_FE
npm run build
cd ..
node scripts/product-experience-browser-smoke.mjs
```

The browser smoke script uses a separate local static server, a separate headless Chrome profile and intercepted fixtures. It does not read or write application database data. It checks Vietnamese/English public views at 1440/768/375/320px, loaded gallery images and zoom, populated/empty reviews, review submission, sample RFQ payloads, completion acknowledgement, seller editor layout, 480px text fields and saved content. Screenshot artifacts are written under `.local/`.
