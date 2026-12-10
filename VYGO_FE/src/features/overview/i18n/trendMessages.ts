import type { TrendOutlook } from '../api/marketTrendsApi'

export type TrendAudience = 'buyer' | 'seller'
export type SupplyBalance = 'scarce' | 'balanced' | 'plenty'
export type ProductTab = 'trending' | 'gainers' | 'orders' | 'rfqs'

type TrendCopy = {
  // Hero board
  pulse: string
  pulseMore: string
  boardWindow: (days: number) => string
  newListing: string
  newSignal: string
  activity: (orders: string, rfqs: string) => string
  weeklyLabel: (values: string) => string
  week: (index: number, value: number) => string
  // Section
  eyebrow: string
  titleLead: string
  titleAccent: string
  subtitle: (days: number) => string
  updated: (time: string) => string
  audienceLabel: string
  audiences: Record<TrendAudience, string>
  stats: { orders: string; rfqs: string; demand: string; listings: string; suppliers: (count: string) => string }
  versus: string
  highlights: { trending: string; gainers: string; fresh: string }
  ordersShort: (count: string) => string
  viewMore: string
  tableTitle: string
  tableCaption: string
  tabs: Record<ProductTab, string>
  columns: {
    rank: string
    product: string
    price: string
    growth: string
    orders: string
    rfqs: string
    trend: string
    action: string
  }
  contactPrice: string
  actions: Record<TrendAudience, string>
  viewAll: string
  emptyTab: string
  categoriesTitle: string
  categoriesCaption: Record<TrendAudience, string>
  categoryColumns: { category: string; outlook: string; demand: string; supply: string; balance: string }
  outlook: Record<TrendOutlook, string>
  balance: Record<TrendAudience, Record<SupplyBalance, string>>
  noCategories: string
  calendarTitle: string
  calendarCaption: Record<TrendAudience, string>
  peak: string
  needs: (count: string) => string
  topCategory: (name: string) => string
  noUpcoming: string
  method: string
  loading: string
}

const vi: TrendCopy = {
  pulse: 'Đang thịnh hành',
  pulseMore: 'Xem toàn bộ xu hướng',
  boardWindow: (days) => `${days} ngày qua`,
  newListing: 'Mới lên sàn',
  newSignal: 'Mới',
  activity: (orders, rfqs) => `${orders} đơn · ${rfqs} hỏi giá`,
  weeklyLabel: (values) => `Hoạt động 8 tuần gần nhất: ${values}`,
  week: (index, value) => `${index === 0 ? 'Tuần này' : `${index} tuần trước`}: ${value}`,

  eyebrow: 'Xu hướng thị trường',
  titleLead: 'Nông sản nào đang',
  titleAccent: 'được quan tâm nhất?',
  subtitle: (days) => `Xếp hạng từ đơn hàng và yêu cầu báo giá thực tế trên VYGO trong ${days} ngày gần nhất.`,
  updated: (time) => `Cập nhật ${time}`,
  audienceLabel: 'Xem theo vai trò',
  audiences: { buyer: 'Người mua', seller: 'Người bán' },
  stats: {
    orders: 'Đơn hàng 30 ngày',
    rfqs: 'Yêu cầu báo giá',
    demand: 'Người mua đang tìm nguồn',
    listings: 'Sản phẩm đang bán',
    suppliers: (count) => `${count} nhà cung cấp`,
  },
  versus: 'so với kỳ trước',
  highlights: { trending: 'Thịnh hành', gainers: 'Tăng mạnh nhất', fresh: 'Mới lên sàn' },
  ordersShort: (count) => `${count} đơn`,
  viewMore: 'Xem thêm',
  tableTitle: 'Bảng xếp hạng sản phẩm',
  tableCaption: 'Điểm xếp hạng = số đơn hàng × 3 + số yêu cầu báo giá trong 30 ngày.',
  tabs: { trending: 'Thịnh hành', gainers: 'Tăng mạnh', orders: 'Bán chạy', rfqs: 'Hỏi giá nhiều' },
  columns: {
    rank: '#',
    product: 'Sản phẩm',
    price: 'Giá tham khảo',
    growth: '30 ngày',
    orders: 'Đơn hàng',
    rfqs: 'Hỏi giá',
    trend: '8 tuần',
    action: 'Thao tác',
  },
  contactPrice: 'Liên hệ',
  actions: { buyer: 'Hỏi giá', seller: 'Bán tương tự' },
  viewAll: 'Xem tất cả sản phẩm',
  emptyTab: 'Chưa có sản phẩm phù hợp.',
  categoriesTitle: 'Cung – cầu theo ngành hàng',
  categoriesCaption: {
    buyer: 'Ngành khan hàng nên đặt sớm; ngành nhiều lựa chọn dễ so giá.',
    seller: 'Ngành nhiều người mua, ít người bán là nơi dễ có đơn nhất.',
  },
  categoryColumns: {
    category: 'Ngành hàng',
    outlook: 'Xu hướng',
    demand: 'Người mua tìm',
    supply: 'Đang bán',
    balance: 'Nhận định',
  },
  outlook: { rising: 'Tăng', steady: 'Ổn định', cooling: 'Giảm' },
  balance: {
    buyer: { scarce: 'Khan hàng — đặt sớm', balanced: 'Cân bằng', plenty: 'Nhiều lựa chọn' },
    seller: { scarce: 'Cơ hội lớn', balanced: 'Cạnh tranh vừa', plenty: 'Cạnh tranh cao' },
  },
  noCategories: 'Chưa đủ dữ liệu để đánh giá ngành hàng.',
  calendarTitle: 'Lịch nhu cầu',
  calendarCaption: {
    buyer: 'Tháng cao điểm dễ khan hàng — nên mua trước.',
    seller: 'Nhu cầu cần giao theo tháng — chuẩn bị sản lượng.',
  },
  peak: 'Cao điểm',
  needs: (count) => `${count} nhu cầu`,
  topCategory: (name) => `Nhiều nhất: ${name}`,
  noUpcoming: 'Chưa có lịch',
  method:
    'Chỉ dùng dữ liệu thực tế trên VYGO: đơn hàng đã xác nhận, yêu cầu báo giá và yêu cầu tìm nguồn. Tăng trưởng so với 30 ngày liền trước.',
  loading: 'Đang tải xu hướng thị trường…',
}

const en: TrendCopy = {
  pulse: 'Trending now',
  pulseMore: 'See all trends',
  boardWindow: (days) => `Last ${days} days`,
  newListing: 'Just listed',
  newSignal: 'New',
  activity: (orders, rfqs) => `${orders} orders · ${rfqs} quote requests`,
  weeklyLabel: (values) => `Activity over the last 8 weeks: ${values}`,
  week: (index, value) => `${index === 0 ? 'This week' : `${index} week${index > 1 ? 's' : ''} ago`}: ${value}`,

  eyebrow: 'Market trends',
  titleLead: 'Which produce is',
  titleAccent: 'in demand right now?',
  subtitle: (days) => `Ranked from real orders and quotation requests on VYGO over the last ${days} days.`,
  updated: (time) => `Updated ${time}`,
  audienceLabel: 'View as',
  audiences: { buyer: 'Buyer', seller: 'Seller' },
  stats: {
    orders: 'Orders, 30 days',
    rfqs: 'Quotation requests',
    demand: 'Buyers sourcing now',
    listings: 'Products for sale',
    suppliers: (count) => `${count} suppliers`,
  },
  versus: 'vs previous period',
  highlights: { trending: 'Trending', gainers: 'Biggest gainers', fresh: 'Just listed' },
  ordersShort: (count) => `${count} orders`,
  viewMore: 'More',
  tableTitle: 'Product ranking',
  tableCaption: 'Score = orders × 3 + quotation requests over 30 days.',
  tabs: { trending: 'Trending', gainers: 'Gainers', orders: 'Best selling', rfqs: 'Most quoted' },
  columns: {
    rank: '#',
    product: 'Product',
    price: 'Reference price',
    growth: '30 days',
    orders: 'Orders',
    rfqs: 'Quotes',
    trend: '8 weeks',
    action: 'Action',
  },
  contactPrice: 'On request',
  actions: { buyer: 'Request quote', seller: 'Sell similar' },
  viewAll: 'Browse all products',
  emptyTab: 'No matching products yet.',
  categoriesTitle: 'Supply and demand by category',
  categoriesCaption: {
    buyer: 'Order early where supply is tight; compare prices where choice is plenty.',
    seller: 'Categories with many buyers and few sellers are where orders come easiest.',
  },
  categoryColumns: {
    category: 'Category',
    outlook: 'Trend',
    demand: 'Buyers searching',
    supply: 'Listed',
    balance: 'Reading',
  },
  outlook: { rising: 'Rising', steady: 'Steady', cooling: 'Cooling' },
  balance: {
    buyer: { scarce: 'Tight — order early', balanced: 'Balanced', plenty: 'Plenty of choice' },
    seller: { scarce: 'Big opportunity', balanced: 'Moderate competition', plenty: 'Crowded' },
  },
  noCategories: 'Not enough activity yet to read categories.',
  calendarTitle: 'Demand calendar',
  calendarCaption: {
    buyer: 'Peak months get tight — buy ahead.',
    seller: 'Needs due for delivery by month — prepare volume.',
  },
  peak: 'Peak',
  needs: (count) => `${count} needs`,
  topCategory: (name) => `Mostly ${name}`,
  noUpcoming: 'None scheduled',
  method:
    'VYGO activity only: confirmed orders, quotation requests and sourcing requests. Growth compares with the previous 30 days.',
  loading: 'Loading market trends…',
}

export const trendMessages = { vi, en }
