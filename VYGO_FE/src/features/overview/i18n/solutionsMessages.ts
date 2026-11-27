import type { Audience } from './overviewMessages'

export type SolutionId =
  'supplier-profile' | 'purchase-request' | 'verification' | 'quotation' | 'matching' | 'trade-order'

type SolutionDetail = {
  label: string
  shortLabel: string
  summary: string
  hint: string
  caption: string
  photoAlt: string
  benefits: string[]
}
type SolutionsCopy = {
  title: string
  accent: string
  description: string
  explore: string
  photoLabel: string
  coverage: string
  filters: Record<Audience, string>
  actions: Record<'suppliers' | 'process' | 'trust', string>
  items: Record<SolutionId, SolutionDetail>
}

const vi: SolutionsCopy = {
  title: 'Từ vùng trồng,',
  accent: 'đến cơ hội hợp tác.',
  description: 'Tìm nguồn hàng, hiểu đối tác, thống nhất điều kiện. Chọn giải pháp phù hợp với điều bạn đang cần.',
  explore: 'Bạn muốn bắt đầu từ đâu?',
  photoLabel: 'KẾT NỐI NÔNG SẢN VIỆT',
  coverage: 'Nội địa & quốc tế',
  filters: { all: 'Tất cả', buyer: 'Người mua', seller: 'Người bán' },
  actions: { suppliers: 'Khám phá nhà cung cấp', process: 'Xem cách hoạt động', trust: 'Tìm hiểu cấp xác minh' },
  items: {
    'supplier-profile': {
      label: 'Giới thiệu nguồn cung',
      hint: 'Đưa năng lực của bạn đến người mua',
      shortLabel: 'Nguồn cung',
      summary: 'Đưa nông sản và năng lực của bạn đến gần người mua phù hợp.',
      caption: 'Từ vùng trồng đến cơ hội giao thương.',
      photoAlt: 'Hạt điều nhân trong đĩa đen trên nền gỗ',
      benefits: [
        'Giới thiệu doanh nghiệp và loại hình kinh doanh',
        'Thể hiện nguồn nông sản và năng lực cung ứng',
        'Giúp người mua tìm hiểu trước khi kết nối',
      ],
    },
    'purchase-request': {
      label: 'Tìm nguồn hàng',
      hint: 'Bắt đầu bằng nhu cầu mua cụ thể',
      shortLabel: 'Tìm hàng',
      summary: 'Nêu sản phẩm, số lượng và nơi nhận để bắt đầu tìm nguồn hàng.',
      caption: 'Nguồn hàng phù hợp, từ nhu cầu rõ ràng.',
      photoAlt: 'Các loại trái cây tươi đa dạng',
      benefits: [
        'Nêu rõ sản phẩm, quy cách và số lượng',
        'Xác định nơi nhận và thời gian cần hàng',
        'Chọn yêu cầu mua nội địa hoặc báo giá quốc tế',
      ],
    },
    verification: {
      label: 'Tìm hiểu độ tin cậy',
      hint: 'Xem thông tin cùng bằng chứng',
      shortLabel: 'Xác minh',
      summary: 'Hiểu đối tác qua thông tin và bằng chứng đã được đối chiếu.',
      caption: 'Hiểu nguồn hàng. Hiểu rõ đối tác.',
      photoAlt: 'Hạt cà phê rang nhìn cận cảnh',
      benefits: [
        'Phân biệt các cấp xác minh từ L0 đến L3',
        'Xem phạm vi thông tin đã được đối chiếu',
        'Đọc bằng chứng trước khi đánh giá đối tác',
      ],
    },
    quotation: {
      label: 'Trao đổi & báo giá',
      hint: 'Làm rõ điều kiện trước khi chốt',
      shortLabel: 'Báo giá',
      summary: 'Cùng làm rõ giá, số lượng và giao nhận trước khi chốt thỏa thuận.',
      caption: 'Thỏa thuận tốt bắt đầu từ sự rõ ràng.',
      photoAlt: 'Hạt điều được chụp cận cảnh',
      benefits: [
        'Trao đổi giá, số lượng và quy cách hàng hóa',
        'Làm rõ thời hạn và điều kiện giao nhận',
        'Thống nhất đề xuất hoặc báo giá còn hiệu lực',
      ],
    },
    matching: {
      label: 'Khám phá đối tác',
      hint: 'Tìm nhà cung cấp theo tiêu chí của bạn',
      shortLabel: 'Đối tác',
      summary: 'Khám phá nhà cung cấp theo nông sản và thị trường bạn quan tâm.',
      caption: 'Mỗi nhu cầu, một kết nối phù hợp.',
      photoAlt: 'Gạo trắng được chụp cận cảnh',
      benefits: [
        'Khám phá theo nhóm nông sản và thị trường',
        'Tham khảo hồ sơ và năng lực người bán',
        'Cân nhắc cấp xác minh khi lựa chọn đối tác',
      ],
    },
    'trade-order': {
      label: 'Theo dõi giao dịch',
      hint: 'Cùng nắm bắt tiến độ thỏa thuận',
      shortLabel: 'Giao dịch',
      summary: 'Theo dõi thỏa thuận và tiến độ giao dịch trong cùng một nơi.',
      caption: 'Kết nối hôm nay. Đồng hành từng bước.',
      photoAlt: 'Vùng trồng lúa trên ruộng bậc thang Việt Nam',
      benefits: [
        'Ghi nhận điều kiện hai bên đã chấp nhận',
        'Theo dõi tiến độ và lịch sử trạng thái',
        'Xác nhận kết quả theo quy trình giao dịch',
      ],
    },
  },
}

const en: SolutionsCopy = {
  title: 'Rooted in the land.',
  accent: 'Connected by opportunity.',
  description: 'Source products, understand partners, agree on terms. Find the right solution for what you need next.',
  explore: 'Where would you like to start?',
  photoLabel: 'CONNECTING VIETNAMESE AGRICULTURE',
  coverage: 'Domestic & international',
  filters: { all: 'All solutions', buyer: 'For buyers', seller: 'For sellers' },
  actions: { suppliers: 'Explore suppliers', process: 'See how it works', trust: 'Explore verification' },
  items: {
    'supplier-profile': {
      label: 'Showcase your supply',
      hint: 'Put your capabilities in front of buyers',
      shortLabel: 'Supply',
      summary: 'Bring your produce and capabilities closer to the right buyers.',
      caption: 'From growing regions to trading opportunities.',
      photoAlt: 'Cashew kernels in a black dish on a wooden surface',
      benefits: [
        'Introduce your business and seller type',
        'Present your products and supply capabilities',
        'Help buyers learn about you before connecting',
      ],
    },
    'purchase-request': {
      label: 'Source products',
      hint: 'Start with your purchasing needs',
      shortLabel: 'Sourcing',
      summary: 'Set your product, quantity and destination to start finding supply.',
      caption: 'The right supply starts with clear needs.',
      photoAlt: 'A variety of fresh fruits',
      benefits: [
        'Specify products, requirements and quantities',
        'Set a delivery destination and preferred timing',
        'Choose a domestic request or international RFQ',
      ],
    },
    verification: {
      label: 'Understand verification',
      hint: 'Review information and its evidence',
      shortLabel: 'Verification',
      summary: 'Understand your partner through information and cross-checked evidence.',
      caption: 'Know your supply. Understand your partner.',
      photoAlt: 'A close view of roasted coffee beans',
      benefits: [
        'Understand verification levels from L0 to L3',
        'See which information has been cross-checked',
        'Review evidence when assessing a partner',
      ],
    },
    quotation: {
      label: 'Discuss & quote',
      hint: 'Clarify terms before reaching agreement',
      shortLabel: 'Quotes',
      summary: 'Clarify pricing, quantities and delivery before reaching an agreement.',
      caption: 'Clear terms are the start of a good agreement.',
      photoAlt: 'A close view of cashew nuts',
      benefits: [
        'Discuss prices, quantities and specifications',
        'Clarify delivery conditions and timing',
        'Agree on an offer or a valid quotation',
      ],
    },
    matching: {
      label: 'Discover partners',
      hint: 'Find suppliers that fit your criteria',
      shortLabel: 'Partners',
      summary: 'Discover suppliers by the products and markets that matter to you.',
      caption: 'Find the right connection for your needs.',
      photoAlt: 'A close view of white rice grains',
      benefits: [
        'Explore by product group and market',
        'Review supplier profiles and capabilities',
        'Consider verification when choosing a partner',
      ],
    },
    'trade-order': {
      label: 'Follow your trade',
      hint: 'Stay aligned on progress together',
      shortLabel: 'Trading',
      summary: 'Keep your agreement and trading progress together in one place.',
      caption: 'Connect today. Follow every step together.',
      photoAlt: 'Terraced rice growing regions in Vietnam',
      benefits: [
        'Record the terms accepted by both parties',
        'Follow progress and status history',
        'Confirm the outcome through the trading process',
      ],
    },
  },
}

export const solutionsMessages = { vi, en }
