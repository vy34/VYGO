import { matchPath } from 'react-router'
import { buyerSalesPaths } from '../../trade/model/buyerSalesPaths'
import { tradeWorkspaceLabels } from '../i18n/workspaceMessages'

export type WorkspaceTab = {
  path: string
  vi: string
  en: string
  relatedPaths?: readonly string[]
}

export type WorkspaceGroup = {
  vi: string
  en: string
  tabs: readonly [WorkspaceTab, ...WorkspaceTab[]]
}

export const buyerWorkspaceGroups = {
  sourcing: {
    vi: 'Tìm nguồn hàng',
    en: 'Sourcing',
    tabs: [
      { path: '/buyer/matching', ...tradeWorkspaceLabels.buyerMatching },
      { path: '/buyer/sourcing-requests', ...tradeWorkspaceLabels.buyerSourcingPosts },
      { path: '/buyer/needs', ...tradeWorkspaceLabels.buyerNeeds },
    ],
  },
  purchasing: {
    vi: 'Mua hàng',
    en: 'Purchasing',
    tabs: [
      { path: buyerSalesPaths.Order, ...tradeWorkspaceLabels.buyerOrders },
      { path: buyerSalesPaths.Quotation, ...tradeWorkspaceLabels.buyerQuotations },
      { path: buyerSalesPaths.Contract, ...tradeWorkspaceLabels.buyerContracts },
      {
        path: '/buyer/requests',
        relatedPaths: ['/buyer/rfqs/new', '/buyer/samples'],
        ...tradeWorkspaceLabels.buyerQuoteRequests,
      },
      { path: '/buyer/quote-comparison', vi: 'So sánh báo giá', en: 'Compare quotations' },
    ],
  },
} satisfies Record<string, WorkspaceGroup>

export const sellerWorkspaceGroups = {
  sales: {
    vi: 'Cơ hội bán hàng',
    en: 'Sales opportunities',
    tabs: [
      { path: '/seller/requests', ...tradeWorkspaceLabels.sellerQuoteRequests },
      { path: '/seller/opportunities', ...tradeWorkspaceLabels.sellerOpportunities },
      { path: '/seller/customers', ...tradeWorkspaceLabels.sellerCustomers },
    ],
  },
  profile: {
    vi: 'Hồ sơ & xác minh',
    en: 'Profile & verification',
    tabs: [
      { path: '/seller/profile', vi: 'Hồ sơ nhà cung cấp', en: 'Supplier profile' },
      { path: '/seller/verification', vi: 'Xác minh', en: 'Verification' },
    ],
  },
} satisfies Record<string, WorkspaceGroup>

export function matchesWorkspaceTab(tab: WorkspaceTab, pathname: string) {
  return [tab.path, ...(tab.relatedPaths ?? [])].some((path) => matchPath({ path, end: false }, pathname))
}
