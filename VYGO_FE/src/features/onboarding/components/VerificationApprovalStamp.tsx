import { useId } from 'react'

export default function VerificationApprovalStamp({ level, vi }: { level: number; vi: boolean }) {
  const inkId = useId()
  return (
    <div
      className="verification-approval-stamp"
      role="img"
      aria-label={`${vi ? 'Hồ sơ đã được duyệt' : 'Application approved'}: L${level}`}
    >
      <svg className="verification-approval-seal" viewBox="0 0 80 80" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <filter id={inkId} x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".055 .075" numOctaves="2" seed="12" result="pressure" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="pressure"
              scale=".65"
              xChannelSelector="R"
              yChannelSelector="G"
              result="impression"
            />
            <feTurbulence type="fractalNoise" baseFrequency=".72" numOctaves="3" seed="7" result="grain" />
            <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" />
            <feComponentTransfer result="pores">
              <feFuncA type="linear" slope="2.6" intercept="-.48" />
            </feComponentTransfer>
            <feComposite in="impression" in2="pores" operator="in" result="texturedInk" />
            <feColorMatrix in="pressure" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1.2 .15" />
            <feComposite in="texturedInk" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${inkId})`}>
          <path
            d="M40 4.5C59.8 4.1 75.6 20.3 75.3 40.2S59.5 75.9 39.6 75.5 4.1 59.8 4.6 39.6 20.2 4.2 40 4.5Z"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <ellipse cx="40.2" cy="40" rx="30.8" ry="31.4" stroke="currentColor" strokeWidth="1.15" opacity=".88" />
          <path
            d="M12 24A33 33 0 0 1 26 10M69 53a33 33 0 0 1-16 17"
            stroke="currentColor"
            strokeWidth=".65"
            opacity=".4"
          />
          <g className="verification-seal-botanical">
            <path d="M25 62C43 68 62 55 63 32M18 51C15 38 22 26 30 22" />
            <path d="M34 63c-6 0-9-3-10-7 6-1 10 2 10 7Zm10-2c0-5 3-8 7-9 0 5-2 8-7 9Zm11-7c-1-5 1-8 5-10 1 5-1 8-5 10ZM18 43c-4-2-5-5-4-9 4 2 6 5 4 9Zm4-11c-1-4 1-7 5-9 1 4-1 7-5 9Z" />
            <path d="M40 22v-7m0 4c-3 0-5-2-5-5 3 0 5 2 5 5Zm0-3c0-3 2-5 5-5 0 3-2 5-5 5Z" />
          </g>
          <text x="40" y="49" textAnchor="middle" className="verification-seal-level">
            L{level}
          </text>
        </g>
      </svg>
    </div>
  )
}
