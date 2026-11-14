# Homepage world map — 2026-11-09

Replaced the connection diagram with a local Natural Earth SVG world map. The selected market highlights its geography and an illustrative connection from Vietnam. The product picker was subsequently removed; supplier URLs now carry only the selected market. Added moving route particles, pulsing connection points, pause/resume, reduced-motion support, section entrance transitions and a direct supplier link in the hero.

Updated the palette following user feedback: pale background, soft green land, white destination labels, green routes and green connection points. Map colors now follow the shared homepage theme; there is no dark green background.

The map sits outside the hero text container with responsive side gutters. Following readability feedback, removed the terrace background and frosted effects: the canvas is a solid pale surface and geography renders at full opacity. The terrace photo remains only in the small source card. Active buttons and route lines retain brand green. The moving route marker is yellow (`#ffca28`) with a warm glow.

The latest design keeps the original SVG geography, destination coordinates and connection paths, and reduces the complete explorer to a maximum of **1240px**. Desktop uses the map on the left and a white selected-market panel on the right. The toolbar and source information sit above/below the map so they do not cover its geography. Compact map labels choose the same three destinations. The panel shows the selected market, domestic/international label, rice/coffee/cashew links and the primary discovery action. Each product link explicitly filters by that category and the selected market; the primary action continues to filter by market only.

At 800px and below, the panel moves below the map and market buttons appear underneath the SVG. At 600px and below, the three product links form a horizontal photo-card row and repeated explanatory text is reduced. The accessible heading, live selection summary, keyboard-accessible links/buttons, pause/resume and reduced-motion support remain available. All interface text is localized in Vietnamese and English, with colors and typography from the shared theme.

Validation:

- `npm run build`: TypeScript and production Vite build passed.
- Headless Chrome: widths 320, 375, 600, 720, 768, 800, 801, 850, 851, 1024, 1440 and 1920px; no horizontal overflow or clipped explorer controls. Pointer hit tests confirm controls are not covered by floating labels at these widths, in Vietnamese and English.
- All three markets: one selected destination, matching selection summary and `/suppliers?market=…` link without an implicit product filter.
- Market panel heading updates with the selected map button; all nine category/market links match their destination filters. Clicking the coffee link after choosing the US opens `/suppliers?category=coffee&market=US` without requiring login.
- Verified that the removed title banner and product picker are absent, the accessible heading remains, and the map is wider than the hero text container on large screens.
- Selected market labels, market codes and primary action have a computed contrast ratio of at least 4.5:1 against their backgrounds.
- Confirmed no background image on the map container, land opacity of 1, and yellow route-marker stroke in the browser.
- Vietnamese and English layouts and labels checked.
- Reduced-motion emulation disables animation; pause/resume changes animation state; route particle offset advances when running.
- Scrolling reveals the trust section; supplier navigation retains filters and remains public.
- No uncaught JavaScript exceptions.

Browser checks use mocked authentication and supplier API responses to isolate presentation and navigation; they do not validate backend behavior. Current screenshots reviewed: `.local/map-emphasis-desktop-vi.png`, `.local/map-emphasis-mobile-vi.png` and their English counterparts.
