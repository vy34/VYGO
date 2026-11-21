import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from '../features/auth/providers/AuthProvider'
import AuthPage from '../features/auth/pages/AuthPage'
import AccountLifecyclePage from '../features/auth/pages/AccountLifecyclePage'
import PasswordResetPage from '../features/auth/pages/PasswordResetPage'
import { AccountRedirect, ProtectedRoute } from '../features/auth/components/ProtectedRoute'
import FoundationPage from '../features/system/pages/FoundationPage'
import { LocaleProvider } from '../shared/i18n/LocaleProvider'
import HomePage from '../features/overview/pages/HomePage'
import MessagePage from '../features/system/pages/MessagePage'
import AdminWorkspace, { AdminOverview, AdminVerification, AdminAccount } from '../features/workspace/pages/AdminWorkspace'
import AdminBusinessesPage from '../features/workspace/pages/AdminBusinessesPage'
import Layout from './layout/Layout'
import SuppliersPage from '../features/suppliers/pages/SuppliersPage'
import SupplierDetailPage from '../features/suppliers/pages/SupplierDetailPage'
import SellerProfilePage from '../features/suppliers/pages/SellerProfilePage'
import BuyerOnboardingPage from '../features/onboarding/pages/BuyerOnboardingPage'
import SellerOnboardingPage from '../features/onboarding/pages/SellerOnboardingPage'
import ProductsPage from '../features/catalog/pages/ProductsPage'
import ProductDetailPage from '../features/catalog/pages/ProductDetailPage'
import SellerProductsPage from '../features/catalog/pages/SellerProductsPage'
import PlansPage from '../features/plans/pages/PlansPage'
import GuidePage from '../features/guide/pages/GuidePage'
import MatchingPage from '../features/trade/pages/MatchingPage'
import RfqsPage, { NewRfqPage } from '../features/trade/pages/RfqsPage'
import SalesPage from '../features/trade/pages/SalesPage'
import SupplierMessagesPage from '../features/trade/pages/SupplierMessagesPage'
import MarketplaceOrdersPage from '../features/trade/pages/MarketplaceOrdersPage'
import MarketplaceOperationsPage from '../features/trade/pages/MarketplaceOperationsPage'
import SellerWorkspace, { SellerOverview, SellerVerification, SellerAccount } from '../features/workspace/pages/SellerWorkspace'
import BuyerWorkspace, { BuyerOverview, BuyerNeeds, BuyerCompanyProfile } from '../features/workspace/pages/BuyerWorkspace'
import WorkspaceAccount from '../features/workspace/components/WorkspaceAccount'
import VerificationSourcesPage from '../features/onboarding/pages/VerificationSourcesPage'
import { NotificationProvider } from '../shared/components/notifications/ToastNotice'

export default function App() {
  return <LocaleProvider><BrowserRouter><AuthProvider><NotificationProvider><Routes>
    <Route element={<ProtectedRoute role="Buyer" onboarding />}><Route path="buyer/onboarding" element={<BuyerOnboardingPage />} /></Route>
    <Route element={<ProtectedRoute role="Seller" onboarding />}><Route path="seller/onboarding" element={<SellerOnboardingPage />} /></Route>
    <Route element={<Layout />}>
      <Route index element={<HomePage />} />
      <Route path="suppliers" element={<SuppliersPage />} />
      <Route path="suppliers/:id" element={<SupplierDetailPage />} />
      <Route path="products" element={<ProductsPage />} />
      <Route path="products/:id" element={<ProductDetailPage />} />
      <Route path="plans" element={<PlansPage />} />
      <Route path="guide" element={<GuidePage />} />
      <Route path="login" element={<AuthPage key="login" mode="login" />} />
      <Route path="register" element={<AuthPage key="register" mode="register" />} />
      <Route path="verify-email" element={<AccountLifecyclePage key="verify" mode="verify" />} />
      <Route path="forgot-password" element={<PasswordResetPage />} />
      <Route path="reset-password" element={<Navigate to="/forgot-password" replace />} />
      <Route element={<ProtectedRoute />}><Route path="account" element={<AccountRedirect />} /></Route>
      <Route element={<ProtectedRoute role="Buyer" />}><Route path="buyer" element={<BuyerWorkspace />}>
        <Route path="messages" element={<SupplierMessagesPage />} />
        <Route path="messages/:id" element={<SupplierMessagesPage />} />
        <Route index element={<BuyerOverview />} />
        <Route path="needs" element={<BuyerNeeds />} />
        <Route path="profile" element={<BuyerCompanyProfile />} />
        <Route path="matching" element={<MatchingPage workspace />} />
        <Route path="requests" element={<RfqsPage workspace="buyer" />} />
        <Route path="requests/:id" element={<RfqsPage workspace="buyer" />} />
        <Route path="sales" element={<SalesPage />} />
        <Route path="sales/:id" element={<SalesPage />} />
        <Route path="samples" element={<RfqsPage key="samples" workspace="buyer" samples />} />
        <Route path="samples/:id" element={<RfqsPage key="sample-history" workspace="buyer" samples />} />
        <Route path="notices" element={<Navigate to="/buyer?notifications=1" replace />} />
        <Route path="account" element={<WorkspaceAccount showSecurity={false} />} />
        <Route path="rfqs/new" element={<NewRfqPage />} />
      </Route></Route>
      <Route element={<ProtectedRoute />}><Route path="rfqs" element={<RfqsPage />} /><Route path="rfqs/:id" element={<RfqsPage />} /></Route>
      <Route element={<ProtectedRoute role="Seller" />}><Route path="seller" element={<SellerWorkspace />}>
        <Route path="messages" element={<SupplierMessagesPage />} />
        <Route path="messages/:id" element={<SupplierMessagesPage />} />
        <Route index element={<SellerOverview />} />
        <Route path="products" element={<SellerProductsPage />} />
        <Route path="profile" element={<SellerProfilePage />} />
        <Route path="verification" element={<SellerVerification />} />
        <Route path="requests" element={<RfqsPage workspace />} />
        <Route path="requests/:id" element={<RfqsPage workspace />} />
        <Route path="sales" element={<SalesPage />} />
        <Route path="sales/:id" element={<SalesPage />} />
        <Route path="commissions" element={<MarketplaceOperationsPage />} />
        <Route path="account" element={<SellerAccount />} />
      </Route></Route>
      <Route element={<ProtectedRoute role="Admin" />}><Route path="admin" element={<AdminWorkspace />}>
        <Route index element={<AdminOverview />} />
        <Route path="businesses" element={<AdminBusinessesPage />} />
        <Route path="businesses/:id" element={<AdminBusinessesPage />} />
        <Route path="verification" element={<AdminVerification />} />
        <Route path="verification-sources" element={<VerificationSourcesPage />} />
        <Route path="commissions" element={<MarketplaceOperationsPage />} />
        <Route path="orders" element={<MarketplaceOrdersPage />} />
        <Route path="orders/:id" element={<MarketplaceOrdersPage />} />
        <Route path="account" element={<AdminAccount />} />
      </Route></Route>
      <Route path="forbidden" element={<MessagePage forbidden />} />
      <Route path="*" element={<MessagePage />} />
    </Route>
    {import.meta.env.DEV && <Route path="system" element={<FoundationPage />} />}
  </Routes></NotificationProvider></AuthProvider></BrowserRouter></LocaleProvider>
}
