const vi = {
  requirements: 'Những điều cần làm rõ',
  both: 'Hai bên cùng tham gia',
  flows: {
    domestic: {
      summary: 'Một sản phẩm. Một yêu cầu mua. Hai bên cùng thống nhất.',
      steps: [
        {
          items: [
            'Loại nông sản và thông tin sản phẩm',
            'Hồ sơ, năng lực của người bán',
            'Phạm vi xác minh và bằng chứng liên quan',
          ],
        },
        {
          items: ['Số lượng và quy cách mong muốn', 'Địa điểm nhận hàng', 'Thời gian cần hàng'],
        },
        {
          items: [
            'Giá và số lượng người bán đề xuất',
            'Điều kiện, thời hạn giao nhận',
            'Người mua xem xét và chấp nhận đề xuất',
          ],
        },
        {
          items: ['Các điều kiện hai bên đã chốt', 'Tiến độ và lịch sử trạng thái', 'Xác nhận hoàn tất theo quy trình'],
        },
      ],
    },
    international: {
      summary: 'Nhiều mặt hàng. Một yêu cầu báo giá. Điều kiện được thống nhất.',
      steps: [
        {
          items: [
            'Danh sách mặt hàng và thông số',
            'Số lượng cần cho từng mặt hàng',
            'Thị trường đích và điều kiện giao thương',
          ],
        },
        {
          items: [
            'Nhóm nông sản và thị trường người bán công bố',
            'Thông tin hồ sơ và năng lực cung ứng',
            'Cấp xác minh và phạm vi bằng chứng',
          ],
        },
        {
          items: [
            'Giá, số lượng và điều kiện giao thương',
            'Thời hạn và các phiên bản báo giá',
            'Người mua chấp nhận báo giá còn hiệu lực',
          ],
        },
        {
          items: [
            'Điều kiện thương mại đã thống nhất',
            'Tiến độ và lịch sử trao đổi trạng thái',
            'Xác nhận kết quả theo quy trình',
          ],
        },
      ],
    },
  },
}
type ShowcaseMessages = {
  [Key in keyof typeof vi]: Key extends 'flows'
    ? Record<'domestic' | 'international', { summary: string; steps: { items: string[] }[] }>
    : string
}
const en: ShowcaseMessages = {
  requirements: 'What to clarify',
  both: 'Both sides take part',
  flows: {
    domestic: {
      summary: 'One product. One purchase request. Mutually agreed terms.',
      steps: [
        {
          items: [
            'Product type and specifications',
            'Supplier profile and capabilities',
            'Verification scope and relevant evidence',
          ],
        },
        {
          items: ['Required quantity and specifications', 'Delivery destination', 'Preferred delivery date'],
        },
        {
          items: [
            'The price and quantity offered',
            'Delivery terms and timing',
            'The buyer reviews and accepts the offer',
          ],
        },
        {
          items: [
            'The terms agreed by both sides',
            'Progress and status history',
            'Completion confirmation through the process',
          ],
        },
      ],
    },
    international: {
      summary: 'Multiple products. One quotation request. Agreed trading terms.',
      steps: [
        {
          items: [
            'Product list and specifications',
            'Required quantities for each product',
            'Target market and trading requirements',
          ],
        },
        {
          items: [
            'Declared product groups and markets',
            'Supplier profile and supply capabilities',
            'Verification level and evidence scope',
          ],
        },
        {
          items: [
            'Prices, quantities and trading terms',
            'Quotation versions and validity',
            'The buyer accepts a valid quotation',
          ],
        },
        {
          items: [
            'Agreed trading conditions',
            'Progress and status history',
            'Outcome confirmation through the process',
          ],
        },
      ],
    },
  },
}
export const showcaseMessages = { vi, en }
