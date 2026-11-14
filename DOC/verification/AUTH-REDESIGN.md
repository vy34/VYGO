# Login and registration redesign — 2026-11-09

Both authentication pages now share the public VYGO theme: light backgrounds, green accents, locally hosted Lora headings, rounded white form panels and pill submit buttons. The header uses the same brand sizing and language controls as the homepage, without its section-navigation menu.

The former solid green illustration panel is replaced with an original SVG collage of rice terraces, rice grains, layered paper shapes, hand-drawn botanical leaves and contour lines. Registration shows Buyer/Seller choices first, followed by full name and company name, a full-width email field and paired password fields on larger screens. Below 900px the illustration is hidden; below 500px all form fields use one column.

Company name is optional for individuals/farmers and 2–200 trimmed characters when supplied. It is stored separately from the contact's full name and returned in auth responses. The eye/eye-off password toggle has a localized accessible name, pressed state and input references; no visible show/hide text remains. Role selection retains native radio inputs and a visible focus state.

Validation:

- TypeScript and Vite production build passes.
- Login and registration, Vietnamese and English, at 320, 375, 500, 600, 768, 900, 901, 1024, 1100, 1440 and 1920px: no horizontal overflow or clipped controls/headings.
- Empty-field validation, password mismatch, Buyer/Seller query defaults and switching, password visibility for both registration password inputs, duplicate-email/credential error rendering, network failure and preserved input values.
- Successful sign-in and registration with API fixtures return to the exact protected pathname, query and hash. Switching between login and registration preserves navigation intent and the Seller role.
- Reduced motion disables the form entrance animation; no uncaught JavaScript exceptions.
- Desktop/mobile screenshots reviewed: `.local/auth-redesign-login-desktop-vi.png`, `.local/auth-redesign-register-desktop-vi.png` and the corresponding mobile/English captures.

Browser checks use mocked API responses and create no database accounts. Backend validation and persistence are covered separately by the 46-test passing .NET suite, including company-name round trips through registration/login/refresh/me and database storage. EF reports no pending model changes. Migration `20261109135424_AddUserCompanyName` was applied to local database `VYGO`. The API process running under Visual Studio must be restarted to load the new code.
