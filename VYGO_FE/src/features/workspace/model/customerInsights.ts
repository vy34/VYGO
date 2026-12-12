import { useState } from 'react'
import { useNavigate } from 'react-router'
import { countries } from '../../../shared/data/countries'
import { buyerCategoryLabel } from '../../../shared/i18n/onboardingMessages'
import { supplierChatApi } from '../../trade/api/supplierChatApi'
import { rfqStatus } from '../../trade/api/tradeApi'
import { stateLabel } from '../../trade/model/salesLabels'
import { unitLabel } from '../../trade/model/salesDraft'
import type { CustomerNextAction, CustomerStage, SellerCustomerLead } from '../api/workspaceApi'

export const customerStages: CustomerStage[] = ['Prospect', 'Requested', 'Quoted', 'Customer']

const stageLabels: Record<CustomerStage, [string, string, string, string]> = {
  Prospect: ['Tiềm năng mới', 'New prospect', 'Phù hợp với ngành hàng bạn đang bán', 'Matches the categories you sell'],
  Requested: ['Đang hỏi giá', 'Requesting', 'Đã gửi yêu cầu báo giá cho bạn', 'Sent you a quote request'],
  Quoted: ['Đã báo giá', 'Quoted', 'Đang cân nhắc báo giá của bạn', 'Considering your quotation'],
  Customer: ['Khách hàng', 'Customer', 'Đã đặt hàng với bạn', 'Has ordered from you'],
}

export const stageLabel = (stage: CustomerStage, vi: boolean) => stageLabels[stage][vi ? 0 : 1]
export const stageHint = (stage: CustomerStage, vi: boolean) => stageLabels[stage][vi ? 2 : 3]

const actionLabels: Record<CustomerNextAction, [string, string]> = {
  RespondRequest: ['Phản hồi yêu cầu báo giá', 'Answer the quote request'],
  FollowUpQuote: ['Theo dõi báo giá đang chờ', 'Follow up the open quotation'],
  FulfillOrder: ['Đang thực hiện đơn hàng', 'Order in progress'],
  Reconnect: ['Chăm sóc lại khách cũ', 'Win back this customer'],
  Connect: ['Chủ động kết nối', 'Reach out first'],
  ContinueChat: ['Tiếp tục trao đổi', 'Continue the conversation'],
  Nurture: ['Duy trì quan hệ', 'Keep in touch'],
}

export const actionLabel = (action: CustomerNextAction, vi: boolean) => actionLabels[action][vi ? 0 : 1]

/** Actions that need the seller's attention now. */
export const urgentActions: CustomerNextAction[] = ['RespondRequest', 'FollowUpQuote', 'Reconnect', 'Connect']

const frequencies: Record<string, [string, string]> = {
  once: ['mua một lần', 'one-off'],
  monthly: ['hằng tháng', 'monthly'],
  quarterly: ['hằng quý', 'quarterly'],
  yearly: ['hằng năm', 'yearly'],
  'as-needed': ['khi có nhu cầu', 'as needed'],
}

export function declaredDemandText(lead: SellerCustomerLead, locale: string, vi: boolean) {
  const demand = lead.declaredDemand
  if (!demand) return ''
  const quantity = Number(demand.quantity)
  const amount =
    demand.quantity && Number.isFinite(quantity)
      ? `${new Intl.NumberFormat(locale).format(quantity)} ${unitLabel(demand.unit, vi)}`
      : ''
  const frequency = frequencies[demand.frequency]?.[vi ? 0 : 1] ?? ''
  return [amount, frequency].filter(Boolean).join(' · ')
}

export const countryName = (code: string | null, vi: boolean) => {
  if (!code) return ''
  const country = countries.find((item) => item.code === code)
  return country ? (vi ? country.vi : country.en) : code
}

export const formatDate = (value: string | null | undefined, locale: string) =>
  value
    ? new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(value))
    : ''

export const formatMoney = (amount: number, currency: string, locale: string) => {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'VND' ? 0 : 2,
      notation: amount >= 1e9 ? 'compact' : 'standard',
    }).format(amount)
  } catch {
    return `${new Intl.NumberFormat(locale).format(amount)} ${currency}`
  }
}

export const documentState = (kind: 'request' | 'quote', state: string, vi: boolean) =>
  kind === 'request' ? rfqStatus(state, vi) : state === 'Expired' ? (vi ? 'Hết hạn' : 'Expired') : stateLabel(state, vi)

/** One plain sentence telling the seller why this buyer matters right now. */
export function leadReason(
  lead: SellerCustomerLead,
  locale: string,
  vi: boolean,
  { compact = false }: { compact?: boolean } = {},
) {
  const n = new Intl.NumberFormat(locale)
  switch (lead.nextAction) {
    case 'RespondRequest': {
      if (compact)
        return vi
          ? `${n.format(lead.openRequests)} yêu cầu báo giá chờ phản hồi`
          : `${n.format(lead.openRequests)} quote ${lead.openRequests === 1 ? 'request' : 'requests'} awaiting a reply`
      const title = lead.latestRequest?.title
      return vi
        ? `${n.format(lead.openRequests)} yêu cầu báo giá đang chờ bạn phản hồi${title ? ` · “${title}”` : ''}`
        : `${n.format(lead.openRequests)} quote request(s) waiting for you${title ? ` · “${title}”` : ''}`
    }
    case 'FollowUpQuote': {
      const due = formatDate(lead.latestQuote?.validUntil, locale)
      return vi
        ? `${n.format(lead.pendingQuotes)} báo giá chờ khách quyết định${due ? ` · hiệu lực đến ${due}` : ''}`
        : `${n.format(lead.pendingQuotes)} quotation(s) awaiting a decision${due ? ` · valid until ${due}` : ''}`
    }
    case 'FulfillOrder':
      return vi
        ? `${n.format(lead.activeOrders)} đơn hàng đang thực hiện`
        : `${n.format(lead.activeOrders)} order(s) in progress`
    case 'Reconnect':
      return vi
        ? `Đơn gần nhất ngày ${formatDate(lead.lastOrderAt, locale)} – đã hơn 3 tháng chưa mua lại`
        : `Last order on ${formatDate(lead.lastOrderAt, locale)} – no repeat purchase for 3+ months`
    default:
      if (lead.marketOrders > 0) {
        const latest = formatDate(lead.lastMarketPurchaseAt, locale)
        if (compact) {
          return vi
            ? `${n.format(lead.marketOrders)} đơn ngành phù hợp ở nơi khác${latest ? ` ·\u00a0gần\u00a0nhất\u00a0${latest}` : ''}`
            : `${n.format(lead.marketOrders)} matching orders elsewhere${latest ? ` ·\u00a0latest\u00a0${latest}` : ''}`
        }
        return vi
          ? `Đã hoàn tất ${n.format(lead.marketOrders)} đơn ngành hàng phù hợp ở nhà cung cấp khác${latest ? ` · gần nhất ${latest}` : ''}`
          : `${n.format(lead.marketOrders)} completed orders in matching categories with other suppliers${latest ? ` · latest ${latest}` : ''}`
      }
      if (lead.declaredDemand?.categories?.length) {
        const categories = lead.declaredDemand.categories
          .map((c) => buyerCategoryLabel(c.code, vi ? 'vi' : 'en'))
          .join(', ')
        return vi ? `Tiêu chí mua hàng phù hợp: ${categories}` : `Matching buying criteria: ${categories}`
      }
      return stageHint(lead.stage, vi)
  }
}

/** Where the primary button of a lead takes the seller; `connect` starts a recommendation chat. */
export function leadTarget(lead: SellerCustomerLead): { to: string } | { connect: true } | null {
  if (lead.nextAction === 'RespondRequest' && lead.latestRequest)
    return { to: `/seller/requests/${lead.latestRequest.id}` }
  if (lead.nextAction === 'FollowUpQuote' && lead.latestQuote) return { to: `/seller/sales/${lead.latestQuote.id}` }
  if (lead.conversationId) return { to: `/seller/messages/${lead.conversationId}` }
  if (lead.canConnect) return { connect: true }
  if (lead.latestQuote) return { to: `/seller/sales/${lead.latestQuote.id}` }
  if (lead.latestRequest) return { to: `/seller/requests/${lead.latestRequest.id}` }
  return null
}

export const leadTargetLabel = (lead: SellerCustomerLead, vi: boolean) => {
  const target = leadTarget(lead)
  if (!target) return ''
  if ('connect' in target) return vi ? 'Kết nối' : 'Connect'
  if (lead.nextAction === 'RespondRequest') return vi ? 'Báo giá ngay' : 'Quote now'
  if (lead.nextAction === 'FollowUpQuote') return vi ? 'Xem báo giá' : 'View quotation'
  if (target.to.startsWith('/seller/messages')) return vi ? 'Nhắn tin' : 'Message'
  return vi ? 'Xem chi tiết' : 'Open'
}

export function useConnectBuyer() {
  const navigate = useNavigate()
  const [connecting, setConnecting] = useState<string>()
  const [error, setError] = useState<unknown>()
  async function connect(buyerId: string) {
    if (connecting) return
    setConnecting(buyerId)
    setError(undefined)
    try {
      const thread = await supplierChatApi.fromBuyerRecommendation(buyerId)
      void navigate(`/seller/messages/${thread.id}`)
    } catch (failure) {
      setError(failure)
    } finally {
      setConnecting(undefined)
    }
  }
  return { connect, connecting, error }
}
