import { Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from '../features/auth/providers/AuthProvider'
import { AccountRedirect, ProtectedRoute } from '../features/auth/components/ProtectedRoute'
import { LocaleProvider, useLocale } from '../shared/i18n/LocaleProvider'
import Layout from './layout/Layout'
import RouteErrorBoundary from './RouteErrorBoundary'
import WorkspaceTabs from '../features/workspace/components/WorkspaceTabs'
import MarketplaceNoticeLink from '../features/trade/components/MarketplaceNoticeLink'
import { buyerSalesPaths } from '../features/trade/model/buyerSalesPaths'
import { buyerWorkspaceGroups, sellerWorkspaceGroups } from '../features/workspace/model/workspaceGroups'
import { NotificationProvider } from '../shared/components/notifications/ToastNotice'
import * as Pages from './lazyPages'

function DeferredPage({ children }: { children: ReactNode }) {
  const { locale } = useLocale()
  return (
    <Suspense
      fallback={
        <div className="page-message" role="status">
          {locale === 'vi' ? 'Đang tải trang…' : 'Loading page…'}
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

/** A route element wrapped in the shared loading fallback. */
const deferred = (page: ReactNode) => <DeferredPage>{page}</DeferredPage>

export default function App() {
  return (
    <LocaleProvider>
      <BrowserRouter>
        <AuthProvider>
          <NotificationProvider>
            <Routes>
              <Route element={<ProtectedRoute role="Buyer" onboarding />}>
                <Route path="buyer/onboarding" element={deferred(<Pages.BuyerOnboardingPage />)} />
              </Route>
              <Route element={<ProtectedRoute role="Seller" onboarding />}>
                <Route path="seller/onboarding" element={deferred(<Pages.SellerOnboardingPage />)} />
              </Route>
              <Route element={<Layout />}>
                <Route index element={deferred(<Pages.HomePage />)} />
                <Route path="suppliers" element={deferred(<Pages.SuppliersPage />)} />
                <Route path="suppliers/:id" element={deferred(<Pages.SupplierDetailPage />)} />
                <Route path="products" element={deferred(<Pages.ProductsPage />)} />
                <Route path="products/:id" element={deferred(<Pages.ProductDetailPage />)} />
                <Route path="plans" element={deferred(<Pages.PlansPage />)} />
                <Route path="guide" element={deferred(<Pages.GuidePage />)} />
                <Route path="login" element={deferred(<Pages.AuthPage key="login" mode="login" />)} />
                <Route path="register" element={deferred(<Pages.AuthPage key="register" mode="register" />)} />
                <Route
                  path="verify-email"
                  element={deferred(<Pages.AccountLifecyclePage key="verify" mode="verify" />)}
                />
                <Route path="forgot-password" element={deferred(<Pages.PasswordResetPage />)} />
                <Route path="reset-password" element={<Navigate to="/forgot-password" replace />} />
                <Route element={<ProtectedRoute />}>
                  <Route path="account" element={<AccountRedirect />} />
                  <Route path="notifications/:id" element={<MarketplaceNoticeLink />} />
                </Route>
                <Route element={<ProtectedRoute role="Buyer" />}>
                  <Route path="buyer" element={deferred(<Pages.BuyerWorkspace />)}>
                    <Route path="calendar" element={deferred(<Pages.CalendarPage key="buyer" workspace="buyer" />)} />
                    <Route path="messages" element={deferred(<Pages.SupplierMessagesPage />)} />
                    <Route path="messages/:id" element={deferred(<Pages.SupplierMessagesPage />)} />
                    <Route index element={deferred(<Pages.BuyerOverview />)} />
                    <Route path="profile" element={deferred(<Pages.BuyerCompanyProfile />)} />
                    <Route element={<WorkspaceTabs group={buyerWorkspaceGroups.sourcing} />}>
                      <Route path="needs" element={deferred(<Pages.BuyerNeeds />)} />
                      <Route path="matching" element={deferred(<Pages.MatchingPage workspace />)} />
                      <Route path="sourcing-requests" element={deferred(<Pages.BuyerSourcingRequestsPage />)} />
                    </Route>
                    <Route element={<WorkspaceTabs group={buyerWorkspaceGroups.purchasing} />}>
                      <Route path="requests" element={deferred(<Pages.RfqsPage workspace="buyer" />)} />
                      <Route path="requests/:id" element={deferred(<Pages.RfqsPage workspace="buyer" />)} />
                      <Route path="rfqs/new" element={deferred(<Pages.NewRfqPage />)} />
                      <Route
                        path={`${buyerSalesPaths.Order}/:id?`}
                        element={deferred(<Pages.SalesPage key="orders" />)}
                      />
                      <Route
                        path={`${buyerSalesPaths.Contract}/:id?`}
                        element={deferred(<Pages.SalesPage key="contracts" buyerRegister="Contract" />)}
                      />
                      <Route
                        path={`${buyerSalesPaths.Quotation}/:id?`}
                        element={deferred(<Pages.SalesPage key="quotations" buyerRegister="Quotation" />)}
                      />
                      <Route path="quote-comparison" element={deferred(<Pages.BuyerQuotationComparisonPage />)} />
                      <Route
                        path="samples"
                        element={deferred(<Pages.RfqsPage key="samples" workspace="buyer" samples />)}
                      />
                      <Route
                        path="samples/:id"
                        element={deferred(<Pages.RfqsPage key="sample-history" workspace="buyer" samples />)}
                      />
                    </Route>
                    <Route path="notices" element={<Navigate to="/buyer?notifications=1" replace />} />
                    <Route path="account" element={deferred(<Pages.WorkspaceAccount />)} />
                  </Route>
                </Route>
                <Route element={<ProtectedRoute />}>
                  <Route path="rfqs" element={deferred(<Pages.RfqsPage />)} />
                  <Route path="rfqs/:id" element={deferred(<Pages.RfqsPage />)} />
                </Route>
                <Route element={<ProtectedRoute role="Seller" />}>
                  <Route
                    path="seller"
                    element={<RouteErrorBoundary>{deferred(<Pages.SellerWorkspace />)}</RouteErrorBoundary>}
                  >
                    <Route path="calendar" element={deferred(<Pages.CalendarPage key="seller" workspace="seller" />)} />
                    <Route path="messages" element={deferred(<Pages.SupplierMessagesPage />)} />
                    <Route path="messages/:id" element={deferred(<Pages.SupplierMessagesPage />)} />
                    <Route index element={deferred(<Pages.SellerOverview />)} />
                    <Route path="products" element={deferred(<Pages.SellerProductsPage />)} />
                    <Route element={<WorkspaceTabs group={sellerWorkspaceGroups.profile} />}>
                      <Route path="profile" element={deferred(<Pages.SellerProfilePage />)} />
                      <Route path="verification" element={deferred(<Pages.SellerVerification />)} />
                    </Route>
                    <Route element={<WorkspaceTabs group={sellerWorkspaceGroups.sales} />}>
                      <Route path="requests" element={deferred(<Pages.RfqsPage workspace />)} />
                      <Route path="requests/:id" element={deferred(<Pages.RfqsPage workspace />)} />
                      <Route path="opportunities" element={deferred(<Pages.SellerSourcingOpportunitiesPage />)} />
                      <Route path="customers" element={deferred(<Pages.SellerCustomersPage />)} />
                    </Route>
                    <Route path="sales" element={deferred(<Pages.SalesPage />)} />
                    <Route path="sales/:id" element={deferred(<Pages.SalesPage />)} />
                    <Route path="commissions" element={deferred(<Pages.MarketplaceOperationsPage />)} />
                    <Route path="follow-ups" element={<Navigate to="/seller" replace />} />
                    <Route path="account" element={deferred(<Pages.SellerAccount />)} />
                    <Route path="banking" element={deferred(<Pages.SellerBankingPage />)} />
                  </Route>
                </Route>
                <Route element={<ProtectedRoute role="Admin" />}>
                  <Route path="admin" element={deferred(<Pages.AdminWorkspace />)}>
                    <Route path="calendar" element={deferred(<Pages.CalendarPage key="admin" workspace="admin" />)} />
                    <Route path="banking" element={<Navigate to="/admin/commissions" replace />} />
                    <Route index element={deferred(<Pages.AdminOverview />)} />
                    <Route path="businesses" element={deferred(<Pages.AdminBusinessesPage />)} />
                    <Route path="businesses/:id" element={deferred(<Pages.AdminBusinessesPage />)} />
                    <Route path="verification" element={deferred(<Pages.AdminVerification />)} />
                    <Route path="commissions" element={deferred(<Pages.MarketplaceOperationsPage />)} />
                    <Route path="orders" element={deferred(<Pages.MarketplaceOrdersPage />)} />
                    <Route path="orders/:id" element={deferred(<Pages.MarketplaceOrdersPage />)} />
                    <Route path="account" element={deferred(<Pages.AdminAccount />)} />
                  </Route>
                </Route>
                <Route path="forbidden" element={deferred(<Pages.MessagePage forbidden />)} />
                <Route path="*" element={deferred(<Pages.MessagePage />)} />
              </Route>
              {import.meta.env.DEV && <Route path="system" element={deferred(<Pages.FoundationPage />)} />}
            </Routes>
          </NotificationProvider>
        </AuthProvider>
      </BrowserRouter>
    </LocaleProvider>
  )
}
