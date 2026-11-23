import { Navigate, useLocation } from 'react-router'

// Retain old links and provider callbacks while banking lives in account settings.
export default function SellerBankingPage() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/seller/account', search, hash: '#banking' }} replace />
}
