# Connection explorer photographs

## World map

`world-map.svg` and `src/features/overview/data/connectionMapData.ts` are generated from Natural Earth 1:110m country geometry, in the public domain: https://www.naturalearthdata.com/about/terms-of-use/
Source: https://github.com/nvkelso/natural-earth-vector/blob/master/geojson/ne_110m_admin_0_countries.geojson
Regenerate from the workspace root with `node scripts/generate-connection-map.mjs`. The map uses an equirectangular projection and illustrative connections, rather than shipping routes or live trading activity. Geometry is bundled locally, with no external map service or runtime requests.

The connection explorer renders an SVG dot pattern through the land geometry as an alpha mask, without country borders. Pins and paths share the same projected coordinates. Eight illustrative paths animate outward from Vietnam to destinations across the world; they are not supplier market filters or claims of live trades or existing partnerships. Reduced-motion mode displays static paths, and animation pauses outside the viewport or when the browser tab is hidden.

## Photographs

Downloaded 2026-11-09 from Pexels. License: https://www.pexels.com/license/
Used as illustrative editorial imagery, not as supplier records or evidence of origin, capacity or certification. Photos are served locally; no third-party image calls at runtime.

| Local asset | Photographer | Source |
| --- | --- | --- |
| vietnam-terraces.jpg | Quang Nguyen Vinh | https://www.pexels.com/photo/green-rice-terraces-2173176/ |
| coffee.jpg | Adam Lukac | https://www.pexels.com/photo/close-up-photography-of-roasted-coffee-beans-773958/ |
| rice.jpg | Polina Tankilevitch | https://www.pexels.com/photo/close-up-photo-of-white-rice-grains-4110251/ |
| cashew.jpg | Engin Akyurt | https://www.pexels.com/photo/close-up-shot-of-cashew-nuts-on-black-bowl-5472144/ |
| fruit.jpg | Patchy Pat | https://www.pexels.com/photo/yellow-mangoes-in-a-woven-basket-7570879/ |

Images were downloaded at 640px wide for products and 1100px for the landscape, JPEG compression q=85. UI crops use CSS object-fit without altering the original downloaded files. Combined size: 456,506 bytes.
