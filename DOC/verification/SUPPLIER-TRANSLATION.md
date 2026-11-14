# Supplier storefront translation

English public supplier pages request `GET /api/v1/suppliers/{id}/translation` after loading the original profile. Vietnamese pages do not request translation. The endpoint only translates published profiles that are visible through the existing supplier service.

The backend calls Google Cloud Translation Basic v2 in plain-text mode with Vietnamese as the source and English as the target. It translates the introduction when the seller has not supplied `DescriptionEn`, plus the tagline, address, business hours, supply capabilities, trade policies and gallery captions. Company and contact names, certificate records, identifiers, links and images remain unchanged. Translations are never written back over seller data.

## Setup

Enable Cloud Translation API and billing in your Google Cloud project. Configure an API key restricted to the Cloud Translation API on the **backend** using `Translation__Google__ApiKey`, or the .NET user-secret `Translation:Google:ApiKey`. Do not put the key in a `VITE_*` variable, source code or frontend configuration. Restart the backend after changing its environment.

For the current Visual Studio setup, right-click the `VYGO_BE` API project, choose **Manage User Secrets**, and merge this property into the existing JSON (replace the placeholder locally):

```json
{
  "Translation:Google:ApiKey": "YOUR_GOOGLE_CLOUD_TRANSLATION_API_KEY"
}
```

Stop and restart the API with Visual Studio, then open a public supplier profile and select English. Do not replace other existing secret settings.

Official API reference: https://docs.cloud.google.com/translate/docs/reference/rest/v2/translate

## Behavior and verification

- Switching to English requests a translation, shows progress, then updates the introduction, tagline, capabilities, policies and captions together.
- A seller-provided English description takes precedence over automatic translation.
- Switching back to Vietnamese shows the original immediately. Requests are canceled when switching language or supplier; a late response cannot replace a different supplier's content.
- Successful translations are cached in backend memory for 24 hours (at most 500 entries). Cache keys include the source text, so changed content is translated again. Restarting the backend clears this cache.
- The endpoint permits 20 requests per minute per client IP; outbound translation requests are serialized and identical requests reuse the cache.
- Missing credentials, provider errors and timeouts keep the original visible, with a clear English notice and retry button. Failures are not cached.
- Unit tests use a fake HTTP handler; an actual Google translation still requires the configured key and enabled API.
