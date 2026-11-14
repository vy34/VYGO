# Verification and FAQ visual redesign — 2026-11-09

The verification section now uses staggered arch-shaped level selectors, a layered paper detail sheet, an original SVG botanical illustration and green editorial headings on a light background. The FAQ uses layered notebook pages, oversized question numbers, numbered pagination, a hand-drawn question illustration and circular navigation. Both sections use VYGO greens, sage accents and white paper; the earlier terracotta and beige palette was replaced following user feedback. Lora regular and italic are served locally with their SIL OFL license.

Verification copy, evidence groups, disclaimer and FAQ answers are preserved in Vietnamese and English. Native buttons, selected states, live announcements, inactive-slide isolation, keyboard navigation, touch swipes, reduced motion and section anchors remain available. Decorative graphics are hidden from assistive technologies.

Checks:

- Production TypeScript/Vite build.
- Verification: all four levels and three evidence groups per level in both languages; no horizontal overflow or clipped level buttons at 320, 375, 600, 768, 850, 851, 1024, 1100, 1440 and 1920px. Native Enter activation and reduced-motion behavior checked.
- FAQ: all five questions, stable slide height, wraparound, numbered pagination, arrow/Home/End keyboard navigation, touch swipes, vertical-scroll gestures and reduced-motion behavior. Responsive checks at 320, 375, 600, 768, 800, 801, 1024, 1440 and 1920px in both languages.
- Desktop and mobile screenshots inspected in `.local/trust-art-desktop-vi.png`, `.local/trust-art-mobile-vi.png`, `.local/faq-carousel-desktop.png` and `.local/faq-carousel-mobile.png`.

Browser checks isolate the frontend with mocked auth and supplier responses. They do not verify backend functionality.
