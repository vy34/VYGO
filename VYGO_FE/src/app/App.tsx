import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AuthProvider } from '../features/auth/providers/AuthProvider'
import { AccountRedirect, ProtectedRoute } from '../features/auth/components/ProtectedRoute'
import { LocaleProvider, useLocale } from '../shared/i18n/LocaleProvider'
import Layout from './layout/Layout'
import { NotificationProvider } from '../shared/components/notifications/ToastNotice'

const AuthPage = lazy(() => import('../features/auth/pages/AuthPage'))
const AccountLifecyclePage = lazy(() => import('../features/auth/pages/AccountLifecyclePage'))
const PasswordResetPage = lazy(() => import('../features/auth/pages/PasswordResetPage'))
const FoundationPage = lazy(() => import('../features/system/pages/FoundationPage'))
const HomePage = lazy(() => import('../features/overview/pages/HomePage'))
const MessagePage = lazy(() => import('../features/system/pages/MessagePage'))
const AdminWorkspace = lazy(() => import('../features/workspace/pages/AdminWorkspace'))
const AdminOverview = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminOverview })),
)
const AdminVerification = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminVerification })),
)
const AdminAccount = lazy(() =>
  import('../features/workspace/pages/AdminWorkspace').then((module) => ({ default: module.AdminAccount })),
)
const AdminBusinessesPage = lazy(() => import('../features/workspace/pages/AdminBusinessesPage'))
const SuppliersPage = lazy(() => import('../features/suppliers/pages/SuppliersPage'))
const SupplierDetailPage = lazy(() => import('../features/suppliers/pages/SupplierDetailPage'))
const SellerProfilePage = lazy(() => import('../features/suppliers/pages/SellerProfilePage'))
const BuyerOnboardingPage = lazy(() => import('../features/onboarding/pages/BuyerOnboardingPage'))
const SellerOnboardingPage = lazy(() => import('../features/onboarding/pages/SellerOnboardingPage'))
const ProductsPage = lazy(() => import('../features/catalog/pages/ProductsPage'))
const ProductDetailPage = lazy(() => import('../features/catalog/pages/ProductDetailPage'))
const SellerProductsPage = lazy(() => import('../features/catalog/pages/SellerProductsPage'))
const PlansPage = lazy(() => import('../features/plans/pages/PlansPage'))
const GuidePage = lazy(() => import('../features/guide/pages/GuidePage'))
const MatchingPage = lazy(() => import('../features/trade/pages/MatchingPage'))
const RfqsPage = lazy(() => import('../features/trade/pages/RfqsPage'))
const NewRfqPage = lazy(() => import('../features/trade/pages/NewRfqPage'))
const SalesPage = lazy(() => import('../features/trade/pages/SalesPage'))
const CalendarPage = lazy(() => import('../features/calendar/CalendarPage'))
const BuyerQuotationComparisonPage = lazy(() => import('../features/trade/pages/BuyerQuotationComparisonPage'))
const BuyerSourcingRequestsPage = lazy(() => import('../features/trade/pages/BuyerSourcingRequestsPage'))
const SellerSourcingOpportunitiesPage = lazy(() => import('../features/trade/pages/SellerSourcingOpportunitiesPage'))
const SupplierMessagesPage = lazy(() => import('../features/trade/pages/SupplierMessagesPage'))
const MarketplaceOrdersPage = lazy(() => import('../features/trade/pages/MarketplaceOrdersPage'))
const MarketplaceOperationsPage = lazy(() => import('../features/trade/pages/MarketplaceOperationsPage'))
const SellerWorkspace = lazy(() => import('../features/workspace/pages/SellerWorkspace'))
const SellerBankingPage = lazy(() => import('../features/banking/pages/SellerBankingPage'))
const SellerOverview = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerOverview })),
)
const SellerVerification = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerVerification })),
)
const SellerAccount = lazy(() =>
  import('../features/workspace/pages/SellerWorkspace').then((module) => ({ default: module.SellerAccount })),
)
const BuyerWorkspace = lazy(() => import('../features/workspace/pages/BuyerWorkspace'))
const BuyerOverview = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerOverview })),
)
const BuyerNeeds = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerNeeds })),
)
const BuyerCompanyProfile = lazy(() =>
  import('../features/workspace/pages/BuyerWorkspace').then((module) => ({ default: module.BuyerCompanyProfile })),
)
const WorkspaceAccount = lazy(() => import('../features/workspace/components/WorkspaceAccount'))
const VerificationSourcesPage = lazy(() => import('../features/onboarding/pages/VerificationSourcesPage'))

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

export default function App() {
  return (
    <LocaleProvider>
      <BrowserRouter>
        <AuthProvider>
          <NotificationProvider>
            <Routes>
              <Route element={<ProtectedRoute role="Buyer" onboarding />}>
                <Route
                  path="buyer/onboarding"
                  element={
                    <DeferredPage>
                      <BuyerOnboardingPage />
                    </DeferredPage>
                  }
                />
              </Route>
              <Route element={<ProtectedRoute role="Seller" onboarding />}>
                <Route
                  path="seller/onboarding"
                  element={
                    <DeferredPage>
                      <SellerOnboardingPage />
                    </DeferredPage>
                  }
                />
              </Route>
              <Route element={<Layout />}>
                <Route
                  index
                  element={
                    <DeferredPage>
                      <HomePage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="suppliers"
                  element={
                    <DeferredPage>
                      <SuppliersPage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="suppliers/:id"
                  element={
                    <DeferredPage>
                      <SupplierDetailPage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="products"
                  element={
                    <DeferredPage>
                      <ProductsPage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="products/:id"
                  element={
                    <DeferredPage>
                      <ProductDetailPage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="plans"
                  element={
                    <DeferredPage>
                      <PlansPage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="guide"
                  element={
                    <DeferredPage>
                      <GuidePage />
                    </DeferredPage>
                  }
                />
                <Route
                  path="login"
                  element={
                    <DeferredPage>
                      <AuthPage key="login" mode="login" />
                    </DeferredPage>
                  }
                />
                <Route
                  path="register"
                  element={
                    <DeferredPage>
                      <AuthPage key="register" mode="register" />
                    </DeferredPage>
                  }
                />
                <Route
                  path="verify-email"
                  element={
                    <DeferredPage>
                      <AccountLifecyclePage key="verify" mode="verify" />
                    </DeferredPage>
                  }
                />
                <Route
                  path="forgot-password"
                  element={
                    <DeferredPage>
                      <PasswordResetPage />
                    </DeferredPage>
                  }
                />
                <Route path="reset-password" element={<Navigate to="/forgot-password" replace />} />
                <Route element={<ProtectedRoute />}>
                  <Route path="account" element={<AccountRedirect />} />
                </Route>
                <Route element={<ProtectedRoute role="Buyer" />}>
                  <Route
                    path="buyer"
                    element={
                      <DeferredPage>
                        <BuyerWorkspace />
                      </DeferredPage>
                    }
                  >
                    <Route
                      path="calendar"
                      element={
                        <DeferredPage>
                          <CalendarPage key="buyer" workspace="buyer" />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="messages"
                      element={
                        <DeferredPage>
                          <SupplierMessagesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="messages/:id"
                      element={
                        <DeferredPage>
                          <SupplierMessagesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      index
                      element={
                        <DeferredPage>
                          <BuyerOverview />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="needs"
                      element={
                        <DeferredPage>
                          <BuyerNeeds />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="profile"
                      element={
                        <DeferredPage>
                          <BuyerCompanyProfile />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="matching"
                      element={
                        <DeferredPage>
                          <MatchingPage workspace />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="requests"
                      element={
                        <DeferredPage>
                          <RfqsPage workspace="buyer" />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="requests/:id"
                      element={
                        <DeferredPage>
                          <RfqsPage workspace="buyer" />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="sales"
                      element={
                        <DeferredPage>
                          <SalesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="sales/:id"
                      element={
                        <DeferredPage>
                          <SalesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="samples"
                      element={
                        <DeferredPage>
                          <RfqsPage key="samples" workspace="buyer" samples />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="quote-comparison"
                      element={
                        <DeferredPage>
                          <BuyerQuotationComparisonPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="sourcing-requests"
                      element={
                        <DeferredPage>
                          <BuyerSourcingRequestsPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="samples/:id"
                      element={
                        <DeferredPage>
                          <RfqsPage key="sample-history" workspace="buyer" samples />
                        </DeferredPage>
                      }
                    />
                    <Route path="notices" element={<Navigate to="/buyer?notifications=1" replace />} />
                    <Route
                      path="account"
                      element={
                        <DeferredPage>
                          <WorkspaceAccount />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="rfqs/new"
                      element={
                        <DeferredPage>
                          <NewRfqPage />
                        </DeferredPage>
                      }
                    />
                  </Route>
                </Route>
                <Route element={<ProtectedRoute />}>
                  <Route
                    path="rfqs"
                    element={
                      <DeferredPage>
                        <RfqsPage />
                      </DeferredPage>
                    }
                  />
                  <Route
                    path="rfqs/:id"
                    element={
                      <DeferredPage>
                        <RfqsPage />
                      </DeferredPage>
                    }
                  />
                </Route>
                <Route element={<ProtectedRoute role="Seller" />}>
                  <Route
                    path="seller"
                    element={
                      <DeferredPage>
                        <SellerWorkspace />
                      </DeferredPage>
                    }
                  >
                    <Route
                      path="calendar"
                      element={
                        <DeferredPage>
                          <CalendarPage key="seller" workspace="seller" />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="messages"
                      element={
                        <DeferredPage>
                          <SupplierMessagesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="messages/:id"
                      element={
                        <DeferredPage>
                          <SupplierMessagesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      index
                      element={
                        <DeferredPage>
                          <SellerOverview />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="products"
                      element={
                        <DeferredPage>
                          <SellerProductsPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="profile"
                      element={
                        <DeferredPage>
                          <SellerProfilePage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="verification"
                      element={
                        <DeferredPage>
                          <SellerVerification />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="requests"
                      element={
                        <DeferredPage>
                          <RfqsPage workspace />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="requests/:id"
                      element={
                        <DeferredPage>
                          <RfqsPage workspace />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="sales"
                      element={
                        <DeferredPage>
                          <SalesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="sales/:id"
                      element={
                        <DeferredPage>
                          <SalesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="commissions"
                      element={
                        <DeferredPage>
                          <MarketplaceOperationsPage />
                        </DeferredPage>
                      }
                    />
                    <Route path="follow-ups" element={<Navigate to="/seller" replace />} />
                    <Route
                      path="opportunities"
                      element={
                        <DeferredPage>
                          <SellerSourcingOpportunitiesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="account"
                      element={
                        <DeferredPage>
                          <SellerAccount />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="banking"
                      element={
                        <DeferredPage>
                          <SellerBankingPage />
                        </DeferredPage>
                      }
                    />
                  </Route>
                </Route>
                <Route element={<ProtectedRoute role="Admin" />}>
                  <Route
                    path="admin"
                    element={
                      <DeferredPage>
                        <AdminWorkspace />
                      </DeferredPage>
                    }
                  >
                    <Route
                      path="calendar"
                      element={
                        <DeferredPage>
                          <CalendarPage key="admin" workspace="admin" />
                        </DeferredPage>
                      }
                    />
                    <Route path="banking" element={<Navigate to="/admin/commissions" replace />} />
                    <Route
                      index
                      element={
                        <DeferredPage>
                          <AdminOverview />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="businesses"
                      element={
                        <DeferredPage>
                          <AdminBusinessesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="businesses/:id"
                      element={
                        <DeferredPage>
                          <AdminBusinessesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="verification"
                      element={
                        <DeferredPage>
                          <AdminVerification />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="verification-sources"
                      element={
                        <DeferredPage>
                          <VerificationSourcesPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="commissions"
                      element={
                        <DeferredPage>
                          <MarketplaceOperationsPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="orders"
                      element={
                        <DeferredPage>
                          <MarketplaceOrdersPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="orders/:id"
                      element={
                        <DeferredPage>
                          <MarketplaceOrdersPage />
                        </DeferredPage>
                      }
                    />
                    <Route
                      path="account"
                      element={
                        <DeferredPage>
                          <AdminAccount />
                        </DeferredPage>
                      }
                    />
                  </Route>
                </Route>
                <Route
                  path="forbidden"
                  element={
                    <DeferredPage>
                      <MessagePage forbidden />
                    </DeferredPage>
                  }
                />
                <Route
                  path="*"
                  element={
                    <DeferredPage>
                      <MessagePage />
                    </DeferredPage>
                  }
                />
              </Route>
              {import.meta.env.DEV && (
                <Route
                  path="system"
                  element={
                    <DeferredPage>
                      <FoundationPage />
                    </DeferredPage>
                  }
                />
              )}
            </Routes>
          </NotificationProvider>
        </AuthProvider>
      </BrowserRouter>
    </LocaleProvider>
  )
}
