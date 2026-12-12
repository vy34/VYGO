import { useId } from 'react'

export default function VerificationApprovalStamp({ level, vi }: { level: number; vi: boolean }) {
  const inkId = useId()
  const branchId = `${inkId}-branch`
  const brandArcId = `${inkId}-brand-arc`
  return (
    <div
      className="verification-approval-stamp"
      role="img"
      aria-label={`${vi ? 'Hồ sơ đã được duyệt' : 'Application approved'}: L${level}`}
    >
      <svg className="verification-approval-seal" viewBox="0 0 80 80" fill="none" aria-hidden="true" focusable="false">
        <defs>
          <filter id={inkId} x="-8%" y="-8%" width="116%" height="116%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".08 .1" numOctaves="2" seed="12" result="pressure" />
            <feDisplacementMap
              in="SourceGraphic"
              in2="pressure"
              scale=".55"
              xChannelSelector="R"
              yChannelSelector="G"
              result="impression"
            />
            <feTurbulence type="fractalNoise" baseFrequency=".78" numOctaves="2" seed="7" result="paper" />
            <feColorMatrix
              in="paper"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  .85 0 0 0 .46"
              result="coverage"
            />
            <feComposite in="impression" in2="coverage" operator="in" result="texturedInk" />
            <feGaussianBlur in="impression" stdDeviation=".18" />
            <feComponentTransfer result="inkBleed">
              <feFuncA type="linear" slope=".17" />
            </feComponentTransfer>
            <feMerge>
              <feMergeNode in="inkBleed" />
              <feMergeNode in="texturedInk" />
            </feMerge>
          </filter>
          <path id={brandArcId} d="M18 40a22 22 0 0 1 44 0" />
          <path
            id={branchId}
            d="M38 64c-6.9-.5-12.9-3.9-17-9.1m6.6 6c-3.7.9-6.7-.5-8.1-3 3.4-.2 6.1.8 8.1 3Zm0 0c-1.7-2.7-1.5-5.1.1-7.1 2.1 2.3 1.9 4.5-.1 7.1Zm6.1 2.3c-2.3-2.1-3-4.4-2.2-6.5 2.8 1.1 3.8 3.7 2.2 6.5Z"
          />
        </defs>
        <g filter={`url(#${inkId})`}>
          <path
            d="M40 4.5C59.8 4.1 75.6 20.3 75.3 40.2S59.5 75.9 39.6 75.5 4.1 59.8 4.6 39.6 20.2 4.2 40 4.5Z"
            stroke="currentColor"
            strokeWidth="2.45"
          />
          <ellipse cx="40.2" cy="40" rx="30.8" ry="31.3" stroke="currentColor" strokeWidth="1.2" />
          <text textAnchor="middle" className="verification-seal-brand">
            <textPath href={`#${brandArcId}`} startOffset="50%">
              VYGO
            </textPath>
          </text>
          <g className="verification-seal-botanical">
            <use href={`#${branchId}`} />
            <use href={`#${branchId}`} transform="translate(80 0) scale(-1 1)" />
          </g>
          <text x="40" y="49" textAnchor="middle" className="verification-seal-level">
            L{level}
          </text>
        </g>
      </svg>
    </div>
  )
}
