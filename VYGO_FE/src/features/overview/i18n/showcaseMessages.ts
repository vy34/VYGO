const vi = {
  journeyLead: 'Từ kết nối đầu tiên',
  journeyAccent: 'đến thỏa thuận rõ ràng.',
  step: 'Bước',
  requirements: 'Những điều cần làm rõ',
  result: 'Kết quả của bước này',
  previous: 'Bước trước',
  next: 'Bước tiếp theo',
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
          result: 'Hiểu rõ nguồn hàng trước khi gửi yêu cầu.',
        },
        {
          items: ['Số lượng và quy cách mong muốn', 'Địa điểm nhận hàng', 'Thời gian cần hàng'],
          result: 'Người bán hiểu đúng nhu cầu để đưa ra đề xuất.',
        },
        {
          items: [
            'Giá và số lượng người bán đề xuất',
            'Điều kiện, thời hạn giao nhận',
            'Người mua xem xét và chấp nhận đề xuất',
          ],
          result: 'Chỉ hình thành giao dịch khi người mua chấp nhận đề xuất.',
        },
        {
          items: ['Các điều kiện hai bên đã chốt', 'Tiến độ và lịch sử trạng thái', 'Xác nhận hoàn tất theo quy trình'],
          result: 'Hai bên cùng theo dõi một thỏa thuận rõ ràng.',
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
          result: 'Một yêu cầu báo giá thể hiện đầy đủ nhu cầu của người mua.',
        },
        {
          items: [
            'Nhóm nông sản và thị trường người bán công bố',
            'Thông tin hồ sơ và năng lực cung ứng',
            'Cấp xác minh và phạm vi bằng chứng',
          ],
          result: 'Chọn đối tác để trao đổi báo giá theo nhu cầu thực tế.',
        },
        {
          items: [
            'Giá, số lượng và điều kiện giao thương',
            'Thời hạn và các phiên bản báo giá',
            'Người mua chấp nhận báo giá còn hiệu lực',
          ],
          result: 'Báo giá được chấp nhận là cơ sở hình thành giao dịch.',
        },
        {
          items: [
            'Điều kiện thương mại đã thống nhất',
            'Tiến độ và lịch sử trao đổi trạng thái',
            'Xác nhận kết quả theo quy trình',
          ],
          result: 'Ghi nhận và cùng theo dõi các điều kiện đã chốt.',
        },
      ],
    },
  },
}
type ShowcaseMessages = {
  [Key in keyof typeof vi]: Key extends 'flows'
    ? Record<'domestic' | 'international', { summary: string; steps: { items: string[]; result: string }[] }>
    : string
}
const en: ShowcaseMessages = {
  journeyLead: 'From the first connection',
  journeyAccent: 'to a clear agreement.',
  step: 'Step',
  requirements: 'What to clarify',
  result: 'What this step leads to',
  previous: 'Previous step',
  next: 'Next step',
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
          result: 'Understand the supply before sending a request.',
        },
        {
          items: ['Required quantity and specifications', 'Delivery destination', 'Preferred delivery date'],
          result: 'The seller can understand your needs and prepare an offer.',
        },
        {
          items: [
            'The price and quantity offered',
            'Delivery terms and timing',
            'The buyer reviews and accepts the offer',
          ],
          result: 'A trade order is created only after the buyer accepts an offer.',
        },
        {
          items: [
            'The terms agreed by both sides',
            'Progress and status history',
            'Completion confirmation through the process',
          ],
          result: 'Both sides follow the same clear agreement.',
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
          result: 'A quotation request that explains the buyer’s full needs.',
        },
        {
          items: [
            'Declared product groups and markets',
            'Supplier profile and supply capabilities',
            'Verification level and evidence scope',
          ],
          result: 'Choose a counterpart to discuss a quotation for your needs.',
        },
        {
          items: [
            'Prices, quantities and trading terms',
            'Quotation versions and validity',
            'The buyer accepts a valid quotation',
          ],
          result: 'An accepted quotation forms the basis for a trade order.',
        },
        {
          items: [
            'Agreed trading conditions',
            'Progress and status history',
            'Outcome confirmation through the process',
          ],
          result: 'Record and follow the terms agreed by both sides.',
        },
      ],
    },
  },
}
export const showcaseMessages = { vi, en }
