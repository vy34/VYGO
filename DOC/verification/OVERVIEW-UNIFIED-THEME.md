# Unified homepage theme — 2026-11-09

The homepage uses a shared visual system for the header, hero, map, solutions, trade journey, verification and FAQ. Subsequent user requests removed the join section and the two supporting trade-journey descriptions, reversed the verification columns on desktop, and restored the previous dark green/gold footer.

The shared source is `VYGO_FE/src/app/styles/overview-theme.css`. Scoped CSS variables define VYGO brand greens, sage surfaces, white panels, borders, radii, section spacing and motion. Shared `overview-heading`, `overview-heading-accent` and `overview-panel` classes establish consistent typography and surfaces. The component styles retain their layout and interaction rules.

Font definitions, responsive type sizes, weights and colors now live in `VYGO_FE/src/shared/styles/theme.css`, imported once from `main.tsx`. All component stylesheets use these shared tokens. The overview hero is capped at 48px and section headings at 36px; see [Shared theme](SHARED-THEME.md) for the current scale and validation.

Changes include:

- Sans-serif lead headings with locally hosted Lora italic accents throughout the page.
- White panels with the same border, corner radius and subtle paper shadow; removed the separate rotated notebook backgrounds.
- Consistent primary and secondary pill buttons, segmented filters, selected states and focus outlines.
- The footer retains its original dark green gradient and pale gold accents at the user's request. Its colors and button styling are maintained separately from the shared light-theme controls.
- Green map origin, markers and selected destinations; removed the separate amber palette.
- Shared field-contour illustration and botanical details; alternating light section backgrounds and common spacing.

Validation:

- `npm run build` passes TypeScript and Vite production compilation.
- Whole-page checks in Vietnamese and English at 320, 375, 600, 768, 800, 850, 1024, 1120, 1440 and 1920px: no horizontal overflow or clipped section headings.
- Compared computed styles across sections: consistent heading sizes, serif accent typography/color, primary button backgrounds/radii and panel backgrounds/borders/radii.
- Existing browser checks passed for six solution selections and audience filters; both trade flows and all eight stages; all four verification levels; all five FAQ answers; twelve product/market combinations; animation controls; keyboard and touch interaction; reduced motion; mobile menu; footer locale, account and cross-page links.
- Full-page screenshots from the initial unification: `.local/unified-overview-1440.png` and `.local/unified-overview-375.png`. Current reversed verification layout and restored footer: `.local/trust-art-desktop-vi.png`, `.local/trust-art-mobile-vi.png`, `.local/footer-redesign-desktop.png` and `.local/footer-redesign-mobile.png`. The targeted verification and footer browser checks were rerun successfully after these changes, alongside a production build.

Browser checks mock authentication and supplier API responses. They verify frontend behavior rather than backend integration.
