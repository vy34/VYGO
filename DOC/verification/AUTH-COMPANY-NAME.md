# Registration company name and artwork — 2026-11-09

- `companyName` is required, distinct from the contact's `displayName`, for both Buyer and Seller registration. Names must contain 2–200 trimmed characters. Missing, null, empty and whitespace-only names return `COMPANY_NAME_REQUIRED`; form validation and the API enforce the same rule.
- Saved in nullable `AspNetUsers.CompanyName`; returned from register, login, refresh and me. Existing accounts remain valid. Account details display the company; a new seller profile defaults to it while an existing profile retains its saved name.
- Removed the optional-company hint, added a localized required label and retained accessible field errors. Registration fields and role options use one column at every breakpoint. Password toggles retain eye/eye-off icons with localized accessible names and keyboard behavior.
- Simplified the auth artwork to one already credited local mango-basket photograph with a short caption. Removed the rice-terrace collage, botanical drawings, paper texture and contour lines. No third-party runtime asset calls.

Validation: frontend production build and all 51 backend tests passed. Browser checks cover required company names (blank and whitespace-only for both roles), trimmed payloads, one-column field alignment, the replacement image, password toggles and Vietnamese/English layouts at 320–1920px. No uncaught JavaScript exceptions or horizontal overflow. Browser API fixtures create no real accounts. Backend integration tests use isolated temporary databases. The database column remains nullable for existing accounts and Admin; no schema migration is needed for this rule.

Local runtime: the existing API is hosted by Visual Studio's debugger and has not reloaded the new contract; restart that debugging session to use the updated API from the live form. No running debugger process was terminated.
