export type SolutionId =
  'supplier-profile' | 'purchase-request' | 'verification' | 'quotation' | 'matching' | 'trade-order'

type SolutionDetail = {
  label: string
  summary: string
  benefits: string[]
}
type SolutionsCopy = {
  title: string
  accent: string
  description: string
  carousel: { role: string; previous: string; next: string; play: string; pause: string }
  verificationLevels: string
  actions: Record<'suppliers' | 'process' | 'trust', string>
  items: Record<SolutionId, SolutionDetail>
}

const vi: SolutionsCopy = {
  title: 'Từ vùng trồng,',
  accent: 'đến cơ hội hợp tác.',
  description: 'Tìm nguồn hàng, hiểu đối tác, thống nhất điều kiện. Chọn giải pháp phù hợp với điều bạn đang cần.',
  carousel: {
    role: 'bộ slide',
    previous: 'Slide trước',
    next: 'Slide tiếp theo',
    play: 'Bật tự chuyển slide',
    pause: 'Tạm dừng tự chuyển slide',
  },
  verificationLevels: 'Các cấp xác minh',
  actions: { suppliers: 'Khám phá nhà cung cấp', process: 'Xem cách hoạt động', trust: 'Tìm hiểu cấp xác minh' },
  items: {
    'supplier-profile': {
      label: 'Giới thiệu nguồn cung',
      summary: 'Đưa nông sản và năng lực của bạn đến gần người mua phù hợp.',
      benefits: [
        'Giới thiệu doanh nghiệp và loại hình kinh doanh',
        'Thể hiện nguồn nông sản và năng lực cung ứng',
        'Giúp người mua tìm hiểu trước khi kết nối',
      ],
    },
    'purchase-request': {
      label: 'Tìm nguồn hàng',
      summary: 'Nêu sản phẩm, số lượng và nơi nhận để bắt đầu tìm nguồn hàng.',
      benefits: [
        'Nêu rõ sản phẩm, quy cách và số lượng',
        'Xác định nơi nhận và thời gian cần hàng',
        'Chọn yêu cầu mua nội địa hoặc báo giá quốc tế',
      ],
    },
    verification: {
      label: 'Kiểm tra hồ\u00a0sơ đối\u00a0tác',
      summary: 'Biết hồ sơ đã được kiểm tra đến đâu trước khi chọn đối tác.',
      benefits: ['Phân biệt thông tin tự khai và giấy tờ đã duyệt', 'Xem bằng chứng và phạm vi đối chiếu'],
    },
    quotation: {
      label: 'Trao đổi & báo giá',
      summary: 'Cùng làm rõ giá, số lượng và giao nhận trước khi chốt thỏa thuận.',
      benefits: [
        'Trao đổi giá, số lượng và quy cách hàng hóa',
        'Làm rõ thời hạn và điều kiện giao nhận',
        'Thống nhất đề xuất hoặc báo giá còn hiệu lực',
      ],
    },
    matching: {
      label: 'Khám phá đối tác',
      summary: 'Khám phá nhà cung cấp theo nông sản và thị trường bạn quan tâm.',
      benefits: [
        'Khám phá theo nhóm nông sản và thị trường',
        'Tham khảo hồ sơ và năng lực người bán',
        'Cân nhắc cấp xác minh khi lựa chọn đối tác',
      ],
    },
    'trade-order': {
      label: 'Theo dõi giao dịch',
      summary: 'Theo dõi thỏa thuận và tiến độ giao dịch trong cùng một nơi.',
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
  carousel: {
    role: 'carousel',
    previous: 'Previous slide',
    next: 'Next slide',
    play: 'Start automatic slide rotation',
    pause: 'Pause automatic slide rotation',
  },
  verificationLevels: 'Verification levels',
  actions: { suppliers: 'Explore suppliers', process: 'See how it works', trust: 'Explore verification' },
  items: {
    'supplier-profile': {
      label: 'Showcase your supply',
      summary: 'Bring your produce and capabilities closer to the right buyers.',
      benefits: [
        'Introduce your business and seller type',
        'Present your products and supply capabilities',
        'Help buyers learn about you before connecting',
      ],
    },
    'purchase-request': {
      label: 'Source products',
      summary: 'Set your product, quantity and destination to start finding supply.',
      benefits: [
        'Specify products, requirements and quantities',
        'Set a delivery destination and preferred timing',
        'Choose a domestic request or international RFQ',
      ],
    },
    verification: {
      label: 'Review partner profiles',
      summary: 'See how thoroughly a profile has been checked before choosing a partner.',
      benefits: ['Distinguish self-reported details from reviewed documents', 'Review the evidence and what it covers'],
    },
    quotation: {
      label: 'Discuss & quote',
      summary: 'Clarify pricing, quantities and delivery before reaching an agreement.',
      benefits: [
        'Discuss prices, quantities and specifications',
        'Clarify delivery conditions and timing',
        'Agree on an offer or a valid quotation',
      ],
    },
    matching: {
      label: 'Discover partners',
      summary: 'Discover suppliers by the products and markets that matter to you.',
      benefits: [
        'Explore by product group and market',
        'Review supplier profiles and capabilities',
        'Consider verification when choosing a partner',
      ],
    },
    'trade-order': {
      label: 'Follow your trade',
      summary: 'Keep your agreement and trading progress together in one place.',
      benefits: [
        'Record the terms accepted by both parties',
        'Follow progress and status history',
        'Confirm the outcome through the trading process',
      ],
    },
  },
}

export const solutionsMessages = { vi, en }
