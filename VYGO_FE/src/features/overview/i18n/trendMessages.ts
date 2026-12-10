import type { Competition, NextTrendReason, TrendOutlook, TrendStage } from '../api/marketTrendsApi'

export type TrendAudience = 'buyer' | 'seller'
export type SupplyBalance = 'scarce' | 'balanced' | 'plenty'
export type ProductTab = 'trending' | 'gainers' | 'orders' | 'rfqs' | 'new'

export type Confidence = 'high' | 'medium' | 'low'

/** Formatted figures a next-trend reason quotes. */
export type ReasonFacts = {
  upcoming: string
  nextOn: string | null
  waiting: string
  listings: string
  growth: string | null
  current: string
  previous: string
  days: number
}

type TrendCopy = {
  window: (days: number) => string
  newListing: string
  newSignal: string
  monthlyLabel: (values: string) => string
  month: (label: string, value: number) => string
  title: string
  analysis: string
  productFilters: string
  unavailable: string
  updated: (time: string) => string
  audienceLabel: string
  audiences: Record<TrendAudience, string>
  stats: { orders: string; rfqs: string; demand: string; listings: string; suppliers: (count: string) => string }
  versus: string
  tableTitle: string
  tableCaption: (days: number) => string
  newListingsCaption: string
  tabs: Record<ProductTab, string>
  columns: {
    rank: string
    product: string
    price: string
    growth: string
    orders: string
    rfqs: string
    trend: string
    listed: string
    action: string
  }
  shortColumns: { price: string; orders: string; rfqs: string; listed: string }
  showMore: (count: number) => string
  showLess: string
  rows: (shown: number, total: number) => string
  contactPrice: string
  actions: Record<TrendAudience, string>
  viewAll: string
  emptyTab: string
  categoriesTitle: string
  sellerCategoriesCaption: string
  categoryChart: {
    supply: string
    demand: (days: number) => string
    scarce: string
    demandCount: (count: string) => string
    growth: (value: string) => string
    listed: (count: string) => string
    upcoming: (count: string) => string
  }
  outlook: Record<TrendOutlook, string>
  balance: Record<TrendAudience, Record<SupplyBalance, string>>
  noCategories: string
  loading: string
  next: {
    title: string
    buyerCaption: string
    columns: {
      category: string
      trend: string
      demand: string
      quarter: string
      competition: string
      outlook: string
      action: string
    }
    stage: Record<TrendStage, string>
    competition: Record<Competition, string>
    sellers: (sellers: string, listings: string) => string
    demand: (count: string) => string
    confidence: Record<Confidence, string>
    reasons: Record<NextTrendReason, (facts: ReasonFacts) => string>
    opportunity: string
    point: {
      actual: (month: string, count: number) => string
      estimate: (month: string, count: number, sofar: number) => string
      forecast: (month: string, count: number, low: number, high: number) => string
    }
    chartLabel: (name: string) => string
    legend: { actual: string; current: string; forecast: string }
    actions: Record<TrendAudience, string>
    empty: string
  }
}

const vi: TrendCopy = {
  window: (days) => `${days} ngày qua`,
  newListing: 'Mới lên sàn',
  newSignal: 'Mới',
  monthlyLabel: (values) => `Hoạt động 6 tháng gần nhất: ${values}`,
  month: (label, value) => `${label}: ${value} lượt đặt mua và hỏi giá`,

  title: 'Xu hướng thị trường',
  analysis: 'Phân tích thị trường',
  productFilters: 'Lọc xu hướng sản phẩm',
  unavailable: 'Hiện chưa có dữ liệu xu hướng để hiển thị.',
  updated: (time) => `Cập nhật ${time}`,
  audienceLabel: 'Xem theo vai trò',
  audiences: { buyer: 'Người mua', seller: 'Người bán' },
  stats: {
    orders: 'Đơn hàng đã xác nhận',
    rfqs: 'Yêu cầu báo giá',
    demand: 'Người mua đang tìm nguồn',
    listings: 'Sản phẩm đang bán',
    suppliers: (count) => `${count} nhà cung cấp`,
  },
  versus: 'so với kỳ trước',
  tableTitle: 'Bảng xếp hạng sản phẩm',
  tableCaption: (days) => `Điểm thịnh hành = số đơn hàng × 3 + số yêu cầu báo giá trong ${days} ngày.`,
  newListingsCaption: 'Các sản phẩm mới nhất theo ngày đăng.',
  tabs: { trending: 'Thịnh hành', gainers: 'Tăng mạnh', orders: 'Bán chạy', rfqs: 'Hỏi giá nhiều', new: 'Mới lên sàn' },
  columns: {
    rank: '#',
    product: 'Sản phẩm',
    price: 'Giá tham khảo',
    growth: 'Tăng trưởng',
    orders: 'Đơn hàng',
    rfqs: 'Hỏi giá',
    trend: '6 tháng',
    listed: 'Ngày đăng',
    action: 'Thao tác',
  },
  shortColumns: { price: 'Giá', orders: 'Đơn', rfqs: 'Hỏi giá', listed: 'Ngày đăng' },
  showMore: (count) => `Xem thêm ${count} sản phẩm`,
  showLess: 'Thu gọn',
  rows: (shown, total) => `Hiển thị ${shown}/${total} sản phẩm`,
  contactPrice: 'Liên hệ',
  actions: { buyer: 'Hỏi giá', seller: 'Bán tương tự' },
  viewAll: 'Xem tất cả sản phẩm',
  emptyTab: 'Chưa có sản phẩm phù hợp.',
  categoriesTitle: 'Cung – cầu theo ngành hàng',
  sellerCategoriesCaption: 'Ngành nhiều người mua, ít người bán là nơi dễ có đơn nhất.',
  categoryChart: {
    supply: 'Sản phẩm đang bán',
    demand: (days) => `Lượt mua và hỏi giá trong ${days} ngày`,
    scarce: 'Khan hàng',
    demandCount: (count) => `${count} lượt mua & hỏi giá`,
    growth: (value) => `Cầu ${value} so với kỳ trước`,
    listed: (count) => `${count} đang bán`,
    upcoming: (count) => `${count} nhu cầu sắp tới`,
  },
  outlook: { rising: 'Tăng', steady: 'Ổn định', cooling: 'Giảm' },
  balance: {
    buyer: { scarce: 'Khan hàng — đặt sớm', balanced: 'Cân bằng', plenty: 'Nhiều lựa chọn' },
    seller: { scarce: 'Cơ hội lớn', balanced: 'Cạnh tranh vừa', plenty: 'Cạnh tranh cao' },
  },
  noCategories: 'Chưa đủ dữ liệu để đánh giá ngành hàng.',
  loading: 'Đang tải xu hướng thị trường…',
  next: {
    title: 'Xu thế ngành hàng',
    buyerCaption: 'Ngành có nhu cầu đang tăng và dự báo còn tăng — nên tìm nguồn, chốt giá sớm.',
    columns: {
      category: 'Ngành hàng',
      trend: 'Xu hướng',
      demand: 'Nhu cầu 30 ngày',
      quarter: '3 tháng',
      competition: 'Cạnh tranh',
      outlook: 'Dự báo 2 tháng tới',
      action: 'Thao tác',
    },
    stage: { breakout: 'Bùng nổ', rising: 'Đang lên', steady: 'Tăng đều' },
    competition: { low: 'Thấp', medium: 'Vừa', high: 'Cao' },
    sellers: (sellers, listings) => `${sellers} nhà bán · ${listings} sản phẩm`,
    demand: (count) => `${count} lượt`,
    confidence: { high: 'Tin cậy cao', medium: 'Tin cậy vừa', low: 'Tin cậy thấp' },
    reasons: {
      'scheduled-demand': ({ upcoming, nextOn }) =>
        nextOn ? `${upcoming} nhu cầu đã hẹn giao, sớm nhất ${nextOn}` : `${upcoming} nhu cầu đã hẹn giao`,
      'demand-gap': ({ waiting, listings }) => `${waiting} nhu cầu đang chờ, mới có ${listings} sản phẩm`,
      momentum: ({ growth, current, previous, days }) =>
        growth
          ? `Nhu cầu ${growth}% trong ${days} ngày (${previous} → ${current} lượt)`
          : `Nhu cầu mới xuất hiện: ${current} lượt trong ${days} ngày`,
      'steady-climb': () => 'Nhu cầu tăng đều qua các tháng gần đây',
    },
    opportunity: 'Nhiều người mua, ít người bán',
    point: {
      actual: (month, count) => `${month}: ${count} lượt`,
      estimate: (month, count, sofar) => `${month}: đã có ${sofar}, ước ${count} lượt khi hết tháng`,
      forecast: (month, count, low, high) => `${month}: dự báo ~${count} lượt (${low}–${high})`,
    },
    chartLabel: (name) => `Nhu cầu theo tháng và dự báo của ${name}`,
    legend: { actual: 'Thực tế', current: 'Tháng này (ước tính)', forecast: 'Dự báo' },
    actions: { buyer: 'Xem nguồn hàng', seller: 'Đăng bán' },
    empty: 'Chưa đủ dữ liệu để chỉ ra ngành nào sắp tăng.',
  },
}

const en: TrendCopy = {
  window: (days) => `Last ${days} days`,
  newListing: 'Just listed',
  newSignal: 'New',
  monthlyLabel: (values) => `Activity over the last 6 months: ${values}`,
  month: (label, value) => `${label}: ${value} orders and quote requests`,

  title: 'Market trends',
  analysis: 'Market analysis',
  productFilters: 'Filter product trends',
  unavailable: 'Market trend data is currently unavailable.',
  updated: (time) => `Updated ${time}`,
  audienceLabel: 'View as',
  audiences: { buyer: 'Buyer', seller: 'Seller' },
  stats: {
    orders: 'Confirmed orders',
    rfqs: 'Quotation requests',
    demand: 'Buyers sourcing now',
    listings: 'Products for sale',
    suppliers: (count) => `${count} suppliers`,
  },
  versus: 'vs previous period',
  tableTitle: 'Product ranking',
  tableCaption: (days) => `Trending score = orders × 3 + quote requests over ${days} days.`,
  newListingsCaption: 'The newest products by listing date.',
  tabs: { trending: 'Trending', gainers: 'Gainers', orders: 'Best selling', rfqs: 'Most quoted', new: 'Just listed' },
  columns: {
    rank: '#',
    product: 'Product',
    price: 'Reference price',
    growth: 'Growth',
    orders: 'Orders',
    rfqs: 'Quotes',
    trend: '6 months',
    listed: 'Listed',
    action: 'Action',
  },
  shortColumns: { price: 'Price', orders: 'Orders', rfqs: 'Quotes', listed: 'Listed' },
  showMore: (count) => `Show ${count} more`,
  showLess: 'Show less',
  rows: (shown, total) => `Showing ${shown} of ${total} products`,
  contactPrice: 'On request',
  actions: { buyer: 'Request quote', seller: 'Sell similar' },
  viewAll: 'Browse all products',
  emptyTab: 'No matching products yet.',
  categoriesTitle: 'Supply and demand by category',
  sellerCategoriesCaption: 'Categories with many buyers and few sellers are where orders come easiest.',
  categoryChart: {
    supply: 'Listed products',
    demand: (days) => `Orders and quote requests over ${days} days`,
    scarce: 'Short supply',
    demandCount: (count) => `${count} orders & quote requests`,
    growth: (value) => `Demand ${value} vs previous period`,
    listed: (count) => `${count} listed`,
    upcoming: (count) => `${count} upcoming needs`,
  },
  outlook: { rising: 'Rising', steady: 'Steady', cooling: 'Cooling' },
  balance: {
    buyer: { scarce: 'Tight — order early', balanced: 'Balanced', plenty: 'Plenty of choice' },
    seller: { scarce: 'Big opportunity', balanced: 'Moderate competition', plenty: 'Crowded' },
  },
  noCategories: 'Not enough activity yet to read categories.',
  loading: 'Loading market trends…',
  next: {
    title: 'Category trends',
    buyerCaption: 'Categories with rising demand, forecast to keep rising — source and lock prices early.',
    columns: {
      category: 'Category',
      trend: 'Trend',
      demand: 'Demand, 30 days',
      quarter: '3 months',
      competition: 'Competition',
      outlook: 'Next 2 months',
      action: 'Action',
    },
    stage: { breakout: 'Breakout', rising: 'Rising', steady: 'Steady climb' },
    competition: { low: 'Low', medium: 'Medium', high: 'High' },
    sellers: (sellers, listings) =>
      `${sellers} ${sellers === '1' ? 'seller' : 'sellers'} · ${listings} ${listings === '1' ? 'product' : 'products'}`,
    demand: (count) => count,
    confidence: { high: 'High confidence', medium: 'Medium confidence', low: 'Low confidence' },
    reasons: {
      'scheduled-demand': ({ upcoming, nextOn }) =>
        `${upcoming} ${upcoming === '1' ? 'need' : 'needs'} scheduled${nextOn ? `, first on ${nextOn}` : ''}`,
      'demand-gap': ({ waiting, listings }) =>
        `${waiting} ${waiting === '1' ? 'need' : 'needs'} waiting, ${listings} ${listings === '1' ? 'product' : 'products'} listed`,
      momentum: ({ growth, current, previous, days }) =>
        growth
          ? `Demand ${growth}% over ${days} days (${previous} → ${current})`
          : `New demand: ${current} in ${days} days`,
      'steady-climb': () => 'Demand has climbed steadily in recent months',
    },
    opportunity: 'Many buyers, few sellers',
    point: {
      actual: (month, count) => `${month}: ${count}`,
      estimate: (month, count, sofar) => `${month}: ${sofar} so far, ~${count} by month end`,
      forecast: (month, count, low, high) => `${month}: forecast ~${count} (${low}–${high})`,
    },
    chartLabel: (name) => `Monthly demand and forecast for ${name}`,
    legend: { actual: 'Actual', current: 'This month (estimated)', forecast: 'Forecast' },
    actions: { buyer: 'Browse sources', seller: 'List product' },
    empty: 'Not enough data yet to show which categories will rise.',
  },
}

export const trendMessages = { vi, en }
