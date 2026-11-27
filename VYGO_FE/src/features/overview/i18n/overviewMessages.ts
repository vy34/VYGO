import type { OverviewIconName } from '../../../shared/components/icons/OverviewIcon'
import type { SolutionId } from './solutionsMessages'

export type Audience = 'all' | 'buyer' | 'seller'
export type TradeFlow = 'domestic' | 'international'

type OverviewCopy = {
  nav: {
    overview: string
    solutions: string
    process: string
    trust: string
    faq: string
    suppliers: string
    products: string
  }
  menuOpen: string
  menuClose: string
  skip: string
  hero: { badge: string; title: string; accent: string; description: string; start: string }
  solutions: {
    eyebrow: string
    title: string
    description: string
    filters: Record<Audience, string>
    shared: string
    count: string
  }
  cards: {
    id: SolutionId
    audience: 'buyer' | 'seller' | 'both'
    icon: OverviewIconName
    title: string
    description: string
  }[]
  process: {
    eyebrow: string
    title: string
    description: string
    flows: Record<TradeFlow, { label: string; summary: string; steps: { title: string; description: string }[] }>
  }
  trust: {
    eyebrow: string
    title: string
    titleLead: string
    titleAccent: string
    description: string
    caption: string
    evidence: string
    disclaimer: string
    levels: { code: string; label: string; title: string; description: string; evidence: string[] }[]
  }
  faq: {
    eyebrow: string
    title: string
    titleLead: string
    titleAccent: string
    description: string
    carousel: { label: string; slide: string; question: string; previous: string; next: string; choose: string }
    items: { question: string; answer: string }[]
  }
  join: {
    eyebrow: string
    title: string
    titleLead: string
    titleAccent: string
    description: string
    buyer: string
    seller: string
    signInPrompt: string
  }
  footer: {
    description: string
    explore: string
    account: string
    tagline: string
    taglineAccent: string
    label: string
    platform: string
    information: string
    coverage: string
    discover: string
    backTop: string
    buyerHint: string
    sellerHint: string
    workspaceHint: string
    rights: string
  }
}

const vi: OverviewCopy = {
  nav: {
    overview: 'Tổng quan',
    solutions: 'Giải pháp',
    process: 'Cách hoạt động',
    trust: 'Xác minh',
    faq: 'Câu hỏi thường gặp',
    suppliers: 'Nhà cung cấp',
    products: 'Sản phẩm',
  },
  menuOpen: 'Mở menu',
  menuClose: 'Đóng menu',
  skip: 'Đến nội dung chính',
  hero: {
    badge: 'Nông sản Việt · Kết nối toàn cầu',
    title: 'Kết nối nông sản Việt.',
    accent: 'Vươn xa từ niềm tin.',
    description:
      'Nền tảng kết nối người bán nông sản Việt Nam với người mua trong nước và quốc tế. Bắt đầu từ thông tin minh bạch, hướng đến những thỏa thuận rõ ràng.',
    start: 'Bắt đầu cùng VYGO',
  },
  solutions: {
    eyebrow: 'ĐÚNG NHU CẦU, ĐÚNG KẾT NỐI',
    title: 'Một nền tảng. Nhiều cơ hội giao thương.',
    description: 'Mỗi bên một nhu cầu, cùng hướng đến một giao dịch rõ ràng và có thể theo dõi.',
    filters: { all: 'Tất cả giải pháp', buyer: 'Dành cho người mua', seller: 'Dành cho người bán' },
    shared: 'Người mua & người bán',
    count: 'giải pháp phù hợp',
  },
  cards: [
    {
      id: 'supplier-profile',
      audience: 'seller',
      icon: 'briefcase',
      title: 'Giới thiệu năng lực người bán',
      description:
        'Một hồ sơ để giới thiệu loại hình, nguồn nông sản và năng lực cung ứng, giúp người mua hiểu hơn về đối tác.',
    },
    {
      id: 'purchase-request',
      audience: 'buyer',
      icon: 'request',
      title: 'Bắt đầu từ nhu cầu thực tế',
      description:
        'Làm rõ loại nông sản, số lượng và nơi nhận hàng qua yêu cầu mua nội địa hoặc yêu cầu báo giá quốc tế.',
    },
    {
      id: 'verification',
      audience: 'both',
      icon: 'shield',
      title: 'Hiểu rõ mức độ xác minh',
      description:
        'Khung L0–L3 giúp phân biệt thông tin tự khai với thông tin đã được đối chiếu, gắn với phạm vi bằng chứng.',
    },
    {
      id: 'quotation',
      audience: 'seller',
      icon: 'document',
      title: 'Thống nhất điều kiện rõ ràng',
      description:
        'Trao đổi giá, số lượng, thời hạn và điều kiện giao nhận qua đề xuất hoặc báo giá trước khi chốt thỏa thuận.',
    },
    {
      id: 'matching',
      audience: 'buyer',
      icon: 'globe',
      title: 'Tìm kết nối phù hợp hơn',
      description:
        'Tiếp cận đối tác theo sản phẩm, thị trường và cấp xác minh; hiểu lý do phù hợp thay vì chỉ nhìn một danh sách.',
    },
    {
      id: 'trade-order',
      audience: 'both',
      icon: 'handshake',
      title: 'Cùng theo dõi thỏa thuận',
      description:
        'Yêu cầu mua và báo giá cùng hướng đến một giao dịch với điều kiện được chốt và lịch sử trạng thái rõ ràng.',
    },
  ],
  process: {
    eyebrow: 'TỪ NHU CẦU ĐẾN THỎA THUẬN',
    title: 'Kết nối theo cách phù hợp với bạn.',
    description:
      'Hai luồng giao thương, cùng một nguyên tắc: hai bên thống nhất điều kiện trước khi hình thành giao dịch.',
    flows: {
      domestic: {
        label: 'Giao dịch nội địa',
        summary: 'Purchase Request · Yêu cầu mua một sản phẩm',
        steps: [
          { title: 'Chọn nông sản', description: 'Tìm hiểu sản phẩm và thông tin của người bán.' },
          { title: 'Gửi yêu cầu mua', description: 'Nêu số lượng, nơi nhận và thời gian mong muốn.' },
          { title: 'Thống nhất đề xuất', description: 'Người bán gửi điều kiện; người mua xem và chấp nhận.' },
          { title: 'Theo dõi giao dịch', description: 'Ghi nhận thỏa thuận, tiến độ và xác nhận hoàn tất.' },
        ],
      },
      international: {
        label: 'Giao thương quốc tế',
        summary: 'RFQ / Quotation · Yêu cầu báo giá nhiều mặt hàng',
        steps: [
          { title: 'Mô tả nhu cầu', description: 'Làm rõ mặt hàng, thông số, số lượng và thị trường đích.' },
          { title: 'Chọn nhà cung cấp', description: 'Tham khảo hồ sơ, cấp xác minh và mức độ phù hợp.' },
          { title: 'Thống nhất báo giá', description: 'Trao đổi phiên bản báo giá và chấp nhận bản còn hiệu lực.' },
          { title: 'Ghi nhận thỏa thuận', description: 'Theo dõi điều kiện đã chốt và tiến độ giao dịch.' },
        ],
      },
    },
  },
  trust: {
    eyebrow: 'TRUST LAYER · L0–L3',
    title: 'Niềm tin bắt đầu từ bằng chứng.',
    titleLead: 'Niềm tin bắt đầu từ',
    titleAccent: 'bằng chứng.',
    description:
      'Không chỉ là một biểu tượng trên hồ sơ. Mỗi cấp xác minh thể hiện phạm vi thông tin được kiểm tra, để người mua hiểu đúng trước khi kết nối.',
    caption: 'Khám phá từng cấp xác minh',
    evidence: 'Nhóm thông tin tham chiếu',
    disclaimer:
      'Cấp xác minh thể hiện mức độ đối chiếu bằng chứng, không phải bảo lãnh chất lượng hay xác nhận đủ điều kiện xuất khẩu.',
    levels: [
      {
        code: 'L0',
        label: 'Thông tin tự khai',
        title: 'Bắt đầu bằng một hồ sơ rõ ràng.',
        description: 'Người bán cung cấp thông tin giới thiệu và liên hệ. Các thông tin ở cấp này chưa được xác minh.',
        evidence: ['Thông tin giới thiệu', 'Thông tin liên hệ', 'Nông sản cung ứng'],
      },
      {
        code: 'L1',
        label: 'Đã duyệt giấy tờ cơ bản',
        title: 'Cấp sau khi Admin đối chiếu và phê duyệt.',
        description:
          'Admin kiểm tra giấy tờ theo loại hình, đối chiếu chủ thể và ghi nguồn kiểm tra trước khi duyệt L1.',
        evidence: ['Giấy tờ theo loại hình', 'Đối chiếu chủ thể', 'Quyết định phê duyệt của Admin'],
      },
      {
        code: 'L2',
        label: 'Bằng chứng bổ sung',
        title: 'Hiểu thêm về phạm vi và năng lực.',
        description:
          'Chứng nhận và tài liệu bổ sung cần được kiểm tra nguồn cấp, thời hạn và phạm vi liên quan đến sản phẩm hoặc thị trường.',
        evidence: ['Chứng nhận liên quan', 'Phạm vi chứng nhận', 'Thời hạn hiệu lực'],
      },
      {
        code: 'L3',
        label: 'Tham chiếu nâng cao',
        title: 'Bổ sung tham chiếu từ giao thương.',
        description:
          'Xem xét bằng chứng giao dịch và tham chiếu đối tác theo chính sách xác minh. Việc xét duyệt cần có người có thẩm quyền quyết định.',
        evidence: ['Tham chiếu đối tác', 'Bằng chứng giao dịch', 'Lịch sử xét duyệt'],
      },
    ],
  },
  faq: {
    eyebrow: 'TÌM HIỂU THÊM',
    title: 'Bạn hỏi, VYGO giải đáp.',
    description: 'Một vài điều cần biết trước khi bắt đầu kết nối.',
    titleLead: 'Bạn hỏi,',
    titleAccent: 'VYGO giải đáp.',
    carousel: {
      label: 'Trình chiếu hỏi đáp',
      slide: 'Trang hỏi đáp',
      question: 'Câu hỏi',
      previous: 'Câu hỏi trước',
      next: 'Câu hỏi tiếp theo',
      choose: 'Xem câu hỏi',
    },
    items: [
      {
        question: 'VYGO dành cho những ai?',
        answer:
          'VYGO hướng đến nông dân, hợp tác xã và doanh nghiệp cung ứng nông sản Việt Nam, cùng người mua cá nhân hoặc doanh nghiệp trong nước và quốc tế.',
      },
      {
        question: 'Tôi có cần đăng nhập để xem trang tổng quan không?',
        answer:
          'Không. Bạn có thể tìm hiểu VYGO, cách hoạt động và khung xác minh ngay trên trang này. Đăng ký tài khoản khi bạn muốn tham gia với vai trò người mua hoặc người bán.',
      },
      {
        question: 'Yêu cầu mua và RFQ khác nhau như thế nào?',
        answer:
          'Purchase Request dành cho yêu cầu mua một sản phẩm nội địa. RFQ là yêu cầu báo giá có thể gồm nhiều mặt hàng và điều kiện thương mại. Cả hai cần người mua chấp nhận đề xuất hoặc báo giá trước khi hình thành giao dịch.',
      },
      {
        question: 'Cấp L0–L3 có bảo đảm chất lượng nông sản không?',
        answer:
          'Không. Cấp xác minh phản ánh mức độ kiểm tra bằng chứng và phạm vi đối chiếu. Người mua vẫn cần xem thông tin sản phẩm, chứng nhận liên quan và thống nhất điều kiện giao dịch với người bán.',
      },
      {
        question: 'Tôi có thể dùng VYGO trên điện thoại không?',
        answer:
          'Có. VYGO được thiết kế cho trình duyệt trên máy tính, máy tính bảng và điện thoại. Bạn sử dụng cùng một tài khoản trên các thiết bị.',
      },
    ],
  },
  join: {
    eyebrow: 'KẾT NỐI TIẾP THEO BẮT ĐẦU TỪ ĐÂY',
    title: 'Bạn mang nhu cầu. VYGO mở kết nối.',
    titleLead: 'Bạn mang nhu cầu.',
    titleAccent: 'VYGO mở kết nối.',
    description: 'Chọn vai trò phù hợp và bắt đầu bằng một tài khoản của riêng bạn.',
    buyer: 'Tôi là người mua',
    seller: 'Tôi là người bán',
    signInPrompt: 'Đã là thành viên VYGO?',
  },
  footer: {
    description: 'Nền tảng kết nối nông sản Việt Nam với người mua trong nước và quốc tế.',
    explore: 'Khám phá VYGO',
    account: 'Tham gia VYGO',
    tagline: 'Nông sản Việt.',
    taglineAccent: 'Kết nối rộng mở.',
    label: 'Thông tin cuối trang',
    platform: 'Nền tảng',
    information: 'Thông tin',
    coverage: 'Việt Nam · Thị trường quốc tế',
    discover: 'Khám phá nhà cung cấp',
    backTop: 'Lên đầu trang',
    buyerHint: 'Tìm nguồn cung phù hợp',
    sellerHint: 'Giới thiệu nông sản của bạn',
    workspaceHint: 'Tiếp tục kết nối cùng VYGO',
    rights: 'Bảo lưu mọi quyền.',
  },
}

const en: OverviewCopy = {
  nav: {
    overview: 'Overview',
    solutions: 'Solutions',
    process: 'How it works',
    trust: 'Verification',
    faq: 'Frequently asked questions',
    suppliers: 'Suppliers',
    products: 'Products',
  },
  menuOpen: 'Open menu',
  menuClose: 'Close menu',
  skip: 'Skip to main content',
  hero: {
    badge: 'Vietnamese agriculture · Global connections',
    title: 'Vietnamese agriculture.',
    accent: 'Growing through trust.',
    description:
      'Connecting Vietnamese agricultural suppliers with domestic and international buyers. Starting with transparent information, working towards clear agreements.',
    start: 'Get started with VYGO',
  },
  solutions: {
    eyebrow: 'THE RIGHT NEEDS, THE RIGHT CONNECTIONS',
    title: 'One platform. More ways to connect.',
    description: 'Different needs on each side, with a shared goal: clear agreements and a traceable trading journey.',
    filters: { all: 'All solutions', buyer: 'For buyers', seller: 'For sellers' },
    shared: 'Buyers & sellers',
    count: 'matching solutions',
  },
  cards: [
    {
      id: 'supplier-profile',
      audience: 'seller',
      icon: 'briefcase',
      title: 'Introduce your capabilities',
      description:
        'A supplier profile to present your business type, agricultural products and supply capabilities, helping buyers understand their potential partner.',
    },
    {
      id: 'purchase-request',
      audience: 'buyer',
      icon: 'request',
      title: 'Start with a real need',
      description:
        'Clarify products, quantities and delivery requirements through a domestic purchase request or an international request for quotation.',
    },
    {
      id: 'verification',
      audience: 'both',
      icon: 'shield',
      title: 'Understand verification levels',
      description:
        'The L0–L3 framework distinguishes self-declared information from reviewed information, within the scope of its supporting evidence.',
    },
    {
      id: 'quotation',
      audience: 'seller',
      icon: 'document',
      title: 'Agree on clear terms',
      description:
        'Discuss prices, quantities, validity and delivery terms through an offer or quotation before confirming an agreement.',
    },
    {
      id: 'matching',
      audience: 'buyer',
      icon: 'globe',
      title: 'Find a better fit',
      description:
        'Explore partners by product, target market and verification level, with reasons behind each potential match.',
    },
    {
      id: 'trade-order',
      audience: 'both',
      icon: 'handshake',
      title: 'Follow your agreement together',
      description:
        'Purchase requests and quotations lead towards a trade order with agreed terms and a clear status history.',
    },
  ],
  process: {
    eyebrow: 'FROM NEEDS TO AGREEMENTS',
    title: 'Connect in the way that fits your needs.',
    description:
      'Two trading journeys share one principle: both sides agree on the terms before a trade order is created.',
    flows: {
      domestic: {
        label: 'Domestic trade',
        summary: 'Purchase Request · Request to buy one product',
        steps: [
          { title: 'Choose a product', description: 'Explore the product and learn about the supplier.' },
          {
            title: 'Send a purchase request',
            description: 'Specify quantity, delivery location and preferred timing.',
          },
          { title: 'Agree on an offer', description: 'The seller proposes terms for the buyer to review and accept.' },
          { title: 'Follow the trade', description: 'Record the agreement, track progress and confirm completion.' },
        ],
      },
      international: {
        label: 'International trade',
        summary: 'RFQ / Quotation · Request a quote for multiple items',
        steps: [
          {
            title: 'Describe your needs',
            description: 'Set out products, specifications, quantities and destination market.',
          },
          { title: 'Choose a supplier', description: 'Consider the profile, verification level and suitability.' },
          {
            title: 'Agree on a quotation',
            description: 'Discuss revisions and accept a quotation that is still valid.',
          },
          { title: 'Record the agreement', description: 'Follow the agreed terms and trading progress.' },
        ],
      },
    },
  },
  trust: {
    eyebrow: 'TRUST LAYER · L0–L3',
    title: 'Trust starts with evidence.',
    titleLead: 'Trust starts with',
    titleAccent: 'evidence.',
    description:
      'More than a badge on a profile. Each verification level describes the scope of information reviewed, helping buyers make informed connections.',
    caption: 'Explore each verification level',
    evidence: 'Reference information',
    disclaimer:
      'Verification reflects the extent of evidence reviewed. It is not a quality guarantee or confirmation of export eligibility.',
    levels: [
      {
        code: 'L0',
        label: 'Self-declared',
        title: 'Start with a clear introduction.',
        description:
          'The supplier provides profile and contact information. Information at this level has not been verified.',
        evidence: ['Supplier introduction', 'Contact information', 'Products supplied'],
      },
      {
        code: 'L1',
        label: 'Basic documents approved',
        title: 'Granted after Admin review and approval.',
        description:
          'Admin checks legal documents, compares the business identity and records verification sources before approving L1.',
        evidence: ['Documents by supplier type', 'Business identity comparison', 'Admin approval decision'],
      },
      {
        code: 'L2',
        label: 'Additional evidence',
        title: 'Understand scope and capabilities.',
        description:
          'Additional certifications and documents need their issuer, validity and scope checked against the relevant product or market.',
        evidence: ['Relevant certifications', 'Certification scope', 'Validity period'],
      },
      {
        code: 'L3',
        label: 'Advanced references',
        title: 'Add references from trading.',
        description:
          'Consider transaction evidence and partner references under the verification policy. An authorized human reviewer makes the decision.',
        evidence: ['Partner references', 'Transaction evidence', 'Review history'],
      },
    ],
  },
  faq: {
    eyebrow: 'LEARN MORE',
    title: 'Your questions, answered.',
    titleLead: 'Your questions,',
    titleAccent: 'answered.',
    description: 'A few things to know before making your first connection.',
    carousel: {
      label: 'FAQ carousel',
      slide: 'Slide',
      question: 'Question',
      previous: 'Previous question',
      next: 'Next question',
      choose: 'View question',
    },
    items: [
      {
        question: 'Who is VYGO for?',
        answer:
          'VYGO is designed for Vietnamese farmers, cooperatives and agricultural businesses, as well as individual and business buyers in domestic and international markets.',
      },
      {
        question: 'Do I need an account to explore this overview?',
        answer:
          'No. You can learn about VYGO, the trading journeys and verification framework on this page. Create an account when you want to join as a buyer or seller.',
      },
      {
        question: 'What is the difference between a Purchase Request and an RFQ?',
        answer:
          'A Purchase Request is a request to buy one domestic product. An RFQ can include multiple items and trading terms. Both require the buyer to accept an offer or quotation before a trade order is created.',
      },
      {
        question: 'Do L0–L3 levels guarantee product quality?',
        answer:
          'No. Verification levels reflect the evidence reviewed and its scope. Buyers should still review product information, relevant certifications and agree on terms with the seller.',
      },
      {
        question: 'Can I use VYGO on my phone?',
        answer:
          'Yes. VYGO is designed for browsers on computers, tablets and phones. You can use the same account across devices.',
      },
    ],
  },
  join: {
    eyebrow: 'YOUR NEXT CONNECTION STARTS HERE',
    title: 'Bring your needs. Open new connections.',
    titleLead: 'Bring your needs.',
    titleAccent: 'Open new connections.',
    description: 'Choose the role that fits you and start with your own account.',
    buyer: 'Join as a buyer',
    seller: 'Join as a seller',
    signInPrompt: 'Already part of VYGO?',
  },
  footer: {
    description: 'Connecting Vietnamese agriculture with buyers in domestic and international markets.',
    explore: 'Explore VYGO',
    account: 'Join VYGO',
    tagline: 'Vietnamese agriculture.',
    taglineAccent: 'Open connections.',
    label: 'Site footer',
    platform: 'Platform',
    information: 'Information',
    coverage: 'Vietnam · International markets',
    discover: 'Explore suppliers',
    backTop: 'Back to top',
    buyerHint: 'Find the right suppliers',
    sellerHint: 'Introduce your products',
    workspaceHint: 'Continue connecting with VYGO',
    rights: 'All rights reserved.',
  },
}

export const overviewMessages = { vi, en }
