import type { SellerOnboardingCopy } from '../model/sellerOnboardingForm'

type Props = { name: string; errors: Record<string, string>; copy: SellerOnboardingCopy }

export default function SellerFieldError({ name, errors, copy }: Props) {
  if (!errors[name]) return null
  return (
    <span className="seller-error" id={`seller-${name}-error`} role="alert">
      {copy[errors[name] as 'required']}
    </span>
  )
}
