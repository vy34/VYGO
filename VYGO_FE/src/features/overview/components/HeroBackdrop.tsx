// Decorative market-chart backdrop: grid lines and a rising trend curve behind the hero copy.
export default function HeroBackdrop() {
  return (
    <div className="hero-backdrop" aria-hidden="true">
      <div className="hero-backdrop-media">
        <svg className="hero-backdrop-chart" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
          <defs>
            <linearGradient id="hero-trend-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#f0d684" stopOpacity="0.2" />
              <stop offset="1" stopColor="#f0d684" stopOpacity="0" />
            </linearGradient>
            <pattern id="hero-trend-grid" width="80" height="80" patternUnits="userSpaceOnUse">
              <path d="M80 0H0V80" fill="none" stroke="#fffdf5" strokeOpacity="0.06" />
            </pattern>
          </defs>
          <rect width="1600" height="900" fill="url(#hero-trend-grid)" />
          <path
            className="hero-backdrop-area"
            d="M0 760 C140 740 220 700 320 712 S520 640 640 650 S840 560 960 548 S1160 470 1260 420 S1460 300 1600 240 V900 H0 Z"
            fill="url(#hero-trend-fill)"
          />
          <path
            className="hero-backdrop-line"
            d="M0 760 C140 740 220 700 320 712 S520 640 640 650 S840 560 960 548 S1160 470 1260 420 S1460 300 1600 240"
            fill="none"
            stroke="#f0d684"
            strokeOpacity="0.45"
            strokeWidth="3"
          />
          <path
            d="M0 820 C200 810 300 790 420 796 S700 740 860 742 S1120 690 1260 672 S1480 610 1600 590"
            fill="none"
            stroke="#a7d9b8"
            strokeOpacity="0.18"
            strokeWidth="2"
            strokeDasharray="6 10"
          />
        </svg>
      </div>
    </div>
  )
}
