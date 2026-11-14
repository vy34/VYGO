# System-wide emphasis — 2026-11-09

Added `src/shared/styles/emphasis.css`, loaded after the base stylesheet, to define the shared foreground hierarchy and strengthen important controls across the application. Public theme foreground variables now reference these system tokens.

Headings, primary actions, form labels, supplier names, capacity/account values and feedback receive stronger weight and darker foregrounds. Descriptions remain regular-weight. Active solution/flow controls, verification levels, map destinations and directory quick filters use stronger brand-green states; selected registration roles and profile options use a clear border and tinted surface. Disabled and error states retain their separate meanings. The existing dark footer palette is preserved.

The map has stronger land/border contrast, selected geography and route strokes. Removed the product picker and its CSS. Its source card now represents Vietnamese agriculture generally, and the supplier link passes only the selected market. No hidden coffee category is applied.

Verification:

- Production TypeScript/Vite build.
- Browser checks in Vietnamese and English at 320–1920px for the map and auth forms; at 320, 375, 768, 1024 and 1440px for home, auth, supplier directory/detail, Buyer/Seller/Admin workspaces, profile editor, forbidden and not-found pages.
- Checked no horizontal overflow, heading emphasis, all market choices, market-only directory URLs, removed picker and pause/resume.
- Regression checks passed for authentication validation, password visibility and error handling; supplier category hierarchy, search and mobile filters; six solutions and audience filters; both trade flows; four verification levels; five FAQ slides, keyboard/touch behavior and reduced motion.
- Critical map button labels, market codes and primary link meet a computed contrast ratio of at least 4.5:1 against their backgrounds.
- Screenshots inspected: `.local/map-emphasis-desktop-vi.png`, `.local/map-emphasis-mobile-vi.png`, `.local/emphasis-suppliers.png` and `.local/auth-redesign-login-desktop-vi.png`.

All fixture data lives in the QA browser only. Checks do not create database accounts or suppliers and do not verify backend integration.
