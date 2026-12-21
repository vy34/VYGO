import OverviewIcon from '../../../shared/components/icons/OverviewIcon'
import { useLocale } from '../../../shared/i18n/LocaleProvider'

const guides = {
  Seller: {
    vi: [
      [
        'Giới thiệu người bán',
        'Giúp người mua nhận biết đúng đơn vị cung ứng.',
        ['Tên và loại hình hoạt động', 'Địa chỉ và email liên hệ', 'Mã số thuế khi áp dụng'],
      ],
      [
        'Bạn cung cấp sản phẩm gì?',
        'Bước này là tùy chọn. Khi thêm sản phẩm, hãy chuẩn bị các thông tin sau.',
        ['Tên và nhóm sản phẩm', 'Khối lượng tối thiểu mỗi đơn', 'Năng lực cung ứng mỗi tháng'],
      ],
      [
        'Hệ thống đánh giá hồ sơ',
        'Cấp dự kiến cập nhật theo giấy tờ bạn tải lên. L1 và L2 đều cần Admin thẩm định.',
        ['L0: chưa có giấy tờ cơ bản', 'L1: Admin đối chiếu giấy tờ', 'L2: Admin kiểm tra chứng nhận'],
      ],
      [
        'Kiểm tra trước khi gửi',
        'Thông tin đã lưu vẫn có thể chỉnh sửa. Hồ sơ chưa tự công khai.',
        ['Xem lại thông tin và tệp gốc', 'Xác nhận tính chính xác', 'Theo dõi kết quả Admin duyệt L1 / L2'],
      ],
    ],
    en: [
      [
        'Introduce your business',
        'Help buyers identify the right supplier.',
        ['Name and business type', 'Address and contact email', 'Tax identifier where applicable'],
      ],
      [
        'What do you supply?',
        'This step is optional. Have these details ready when adding a product.',
        ['Product name and category', 'Minimum order quantity', 'Monthly supply capacity'],
      ],
      [
        'Your documents determine the level',
        'The estimate updates with your uploads. Both L1 and L2 require Admin review.',
        ['L0: no basic documents yet', 'L1: Admin reviews legal documents', 'L2: Admin reviews certificates'],
      ],
      [
        'Check before submitting',
        'You can update your information later. Your profile stays unpublished.',
        ['Review information and originals', 'Confirm accuracy', 'Track your L1 / L2 Admin review'],
      ],
    ],
  },
  Buyer: {
    vi: [
      [
        'Bắt đầu từ doanh nghiệp',
        'Thông tin liên hệ giúp nhà cung cấp phản hồi đúng người.',
        ['Tên doanh nghiệp và quốc gia', 'Người phụ trách mua hàng', 'Email nhận phản hồi'],
      ],
      [
        'Nói rõ nhu cầu của bạn',
        'Khối lượng dự kiến giúp nhà cung cấp đánh giá khả năng đáp ứng.',
        ['Ngành hàng đang tìm', 'Khối lượng và tần suất mua', 'Điểm đến và quy cách nếu có'],
      ],
      [
        'Chọn tiêu chí nhà cung cấp',
        'Đây là yêu cầu của bạn đối với người bán, không phải cấp xác minh cho Buyer.',
        ['Mức hồ sơ tối thiểu của Seller', 'Chứng nhận phù hợp nếu cần', 'Truy xuất và kiểm tra thực địa'],
      ],
      [
        'Sẵn sàng tìm nguồn hàng',
        'Kiểm tra nhu cầu đã khai trước khi khám phá các nhà cung cấp.',
        ['Thông tin doanh nghiệp', 'Nhu cầu và tiêu chí tìm kiếm', 'Có thể quay lại chỉnh sửa'],
      ],
    ],
    en: [
      [
        'Start with your business',
        'Contact details help suppliers reach the right person.',
        ['Business name and country', 'Purchasing contact', 'Email for responses'],
      ],
      [
        'Describe your needs',
        'Indicative volumes help suppliers assess their capacity.',
        ['Category you are sourcing', 'Volume and purchasing frequency', 'Destination and specifications, if known'],
      ],
      [
        'Choose supplier criteria',
        'These are requirements for sellers, not a verification level for the Buyer.',
        ['Minimum Seller profile level', 'Relevant certificates, if needed', 'Traceability and site review'],
      ],
      [
        'Ready to find suppliers',
        'Check your needs before exploring the supplier directory.',
        ['Company information', 'Sourcing needs and criteria', 'Return to edit anytime'],
      ],
    ],
  },
}

export default function OnboardingGuide({ role, step }: { role: 'Buyer' | 'Seller'; step: number }) {
  const { locale } = useLocale()
  const [title, description, items] = guides[role][locale][step]
  const note =
    role === 'Buyer'
      ? locale === 'vi'
        ? 'Bản nháp được lưu theo tài khoản. Bạn có thể quay lại cập nhật thông tin doanh nghiệp và nhu cầu tìm nguồn hàng.'
        : 'Drafts are saved to your account. Return anytime to update your company information and sourcing needs.'
      : locale === 'vi'
        ? 'Thông tin và tài liệu được lưu riêng theo tài khoản. Chỉ công khai hồ sơ người bán khi bạn chủ động chọn.'
        : 'Information and documents are private to your account. Seller profiles are published only when you choose.'
  return (
    <aside className="onboarding-guide">
      <p className="onboarding-guide-eyebrow">
        {locale === 'vi' ? 'THIẾT LẬP TÀI KHOẢN' : 'ACCOUNT SETUP'} ·{' '}
        {role === 'Seller' ? (locale === 'vi' ? 'NGƯỜI BÁN' : 'SELLER') : locale === 'vi' ? 'NGƯỜI MUA' : 'BUYER'}
      </p>
      <h2>{title}</h2>
      <p>{description}</p>
      <ul>
        {(items as string[]).map((item) => (
          <li key={item}>
            <OverviewIcon name="check" size={17} />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <div className="onboarding-guide-note">
        <OverviewIcon name="shield" size={20} />
        <p>{note}</p>
      </div>
    </aside>
  )
}
