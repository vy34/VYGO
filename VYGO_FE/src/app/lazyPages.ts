import { lazy } from 'react'

/** Route pages, each loaded on first visit. */
export const AuthPage = lazy(() => import('../features/auth/pages/AuthPage'))
export const AccountLifecyclePage = lazy(() => import('../features/auth/pages/AccountLifecyclePage'))
export const PasswordResetPage = lazy(() => import('../features/auth/pages/PasswordResetPage'))
export const FoundationPage = lazy(() => import('../features/system/pages/FoundationPage'))
export const HomePage = lazy(() => import('../features/overview/pages/HomePage'))
export const MessagePage = lazy(() => import('../features/system/pages/MessagePage'))
export const AdminWorkspace = lazy(() => import('../features/workspace/pages/AdminWorkspace'))
export const AdminOverview = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminOverview })),
)
export const AdminVerification = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminVerification })),
)
export const AdminAccount = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminAccount })),
)
export const AdminBusinessesPage = lazy(() => import('../features/workspace/pages/AdminBusinessesPage'))
export const SuppliersPage = lazy(() => import('../features/suppliers/pages/SuppliersPage'))
export const SupplierDetailPage = lazy(() => import('../features/suppliers/pages/SupplierDetailPage'))
export const SellerProfilePage = lazy(() => import('../features/suppliers/pages/SellerProfilePage'))
export const BuyerOnboardingPage = lazy(() => import('../features/onboarding/pages/BuyerOnboardingPage'))
export const SellerOnboardingPage = lazy(() => import('../features/onboarding/pages/SellerOnboardingPage'))
export const ProductsPage = lazy(() => import('../features/catalog/pages/ProductsPage'))
export const ProductDetailPage = lazy(() => import('../features/catalog/pages/ProductDetailPage'))
export const SellerProductsPage = lazy(() => import('../features/catalog/pages/SellerProductsPage'))
export const PlansPage = lazy(() => import('../features/plans/pages/PlansPage'))
export const GuidePage = lazy(() => import('../features/guide/pages/GuidePage'))
export const MatchingPage = lazy(() => import('../features/trade/pages/MatchingPage'))
export const RfqsPage = lazy(() => import('../features/trade/pages/RfqsPage'))
export const NewRfqPage = lazy(() => import('../features/trade/pages/NewRfqPage'))
export const SalesPage = lazy(() => import('../features/trade/pages/SalesPage'))
export const CalendarPage = lazy(() => import('../features/calendar/CalendarPage'))
export const BuyerQuotationComparisonPage = lazy(() => import('../features/trade/pages/BuyerQuotationComparisonPage'))
export const BuyerSourcingRequestsPage = lazy(() => import('../features/trade/pages/BuyerSourcingRequestsPage'))
export const SellerSourcingOpportunitiesPage = lazy(
  () => import('../features/trade/pages/SellerSourcingOpportunitiesPage'),
)
export const SupplierMessagesPage = lazy(() => import('../features/trade/pages/SupplierMessagesPage'))
export const MarketplaceOrdersPage = lazy(() => import('../features/trade/pages/MarketplaceOrdersPage'))
export const MarketplaceOperationsPage = lazy(() => import('../features/trade/pages/MarketplaceOperationsPage'))
export const SellerWorkspace = lazy(() => import('../features/workspace/pages/SellerWorkspace'))
export const SellerBankingPage = lazy(() => import('../features/banking/pages/SellerBankingPage'))
export const SellerOverview = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerOverview })),
)
export const SellerVerification = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerVerification })),
)
export const SellerAccount = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerAccount })),
)
export const BuyerWorkspace = lazy(() => import('../features/workspace/pages/BuyerWorkspace'))
export const BuyerOverview = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerOverview })),
)
export const BuyerNeeds = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerNeeds })),
)
export const BuyerCompanyProfile = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerCompanyProfile })),
)
export const WorkspaceAccount = lazy(() => import('../features/workspace/components/WorkspaceAccount'))
export const VerificationSourcesPage = lazy(() => import('../features/onboarding/pages/VerificationSourcesPage'))
