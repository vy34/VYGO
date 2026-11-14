import { useState } from 'react'
import { Link } from 'react-router'
import OverviewIcon from '../shared/components/OverviewIcon'
import { useLocale } from '../shared/i18n/LocaleProvider'
import { guideLabels } from '../shared/i18n/guideMessages'
import './guide.css'

const messages = {
  vi: {
    seller: 'Dành cho người bán', buyer: 'Dành cho người mua', faq: 'Câu hỏi thường gặp',
    sellerSteps: [
      ['Tạo tài khoản người bán', 'Chọn vai trò Người bán khi đăng ký, sau đó hoàn thiện thông tin doanh nghiệp, hợp tác xã hoặc hộ sản xuất.'],
      ['Bổ sung hồ sơ xác minh', 'Trong khu vực của tôi, mở Giấy tờ & chứng nhận để bổ sung giấy phép, chứng nhận và bằng chứng liên quan. Theo dõi kết quả thẩm định tại đây.'],
      ['Hoàn thiện gian hàng', 'Mở Hồ sơ gian hàng, nhập tên hiển thị, địa phương, mô tả, nhóm hàng và thị trường hướng đến. Lưu hồ sơ và chọn công khai khi thông tin đã sẵn sàng.'],
      ['Thêm và công khai sản phẩm', 'Mở Quản lý sản phẩm để thêm ảnh, mô tả, quy cách và số lượng tối thiểu. Kiểm tra bản nháp trước khi công khai. Gian hàng cần được công khai để sản phẩm hiển thị với người mua.'],
      ['Theo dõi yêu cầu báo giá', 'Trong khu vực của tôi, kiểm tra các yêu cầu báo giá (RFQ) nhận được và phản hồi theo nhu cầu của người mua.'],
    ],
    buyerSteps: [
      ['Tạo tài khoản người mua', 'Chọn vai trò Người mua khi đăng ký và hoàn thiện thông tin cùng nhu cầu tìm nguồn hàng.'],
      ['Tìm nhà cung cấp', 'Vào Nhà cung cấp, tìm theo tên hoặc dùng bộ lọc nhóm hàng, địa phương, thị trường và cấp xác minh.'],
      ['Xem hồ sơ và sản phẩm', 'Mở hồ sơ nhà cung cấp để xem năng lực cung ứng, sản phẩm và phạm vi xác minh trước khi kết nối.'],
      ['Gửi yêu cầu báo giá', 'Trong khu vực của tôi, sử dụng mục tìm nguồn hàng và yêu cầu báo giá để mô tả hàng cần mua, số lượng và các tiêu chí liên quan. Theo dõi phản hồi trong danh sách RFQ.'],
    ],
    questions: [
      ['Vì sao sản phẩm chưa hiển thị công khai?', 'Kiểm tra trạng thái của cả gian hàng và sản phẩm. Sản phẩm còn ở bản nháp hoặc thuộc gian hàng chưa công khai sẽ chưa hiển thị với người mua.'],
      ['Gói tài khoản có thay đổi cấp xác minh không?', 'Không. Gói tài khoản và cấp xác minh là hai phần riêng biệt. Cấp xác minh phụ thuộc vào bằng chứng và kết quả thẩm định.'],
      ['Có thể sửa thông tin sau khi lưu không?', 'Có. Vào Khu vực của tôi để cập nhật gian hàng, sản phẩm và hồ sơ. Kiểm tra thông báo lưu thành công sau mỗi thay đổi.'],
    ],
    account: 'Vào khu vực của tôi', suppliers: 'Khám phá nhà cung cấp',
  },
  en: {
    seller: 'For sellers', buyer: 'For buyers', faq: 'Frequently asked questions',
    sellerSteps: [
      ['Create a seller account', 'Choose Seller when registering, then complete your company, cooperative or producer information.'],
      ['Add verification documents', 'In your workspace, open Documents & certificates to add licenses, certificates and supporting evidence. Follow review results there.'],
      ['Complete your storefront', 'Open Storefront profile and enter your display name, location, description, categories and target markets. Save and publish when ready.'],
      ['Add and publish products', 'Open Manage products to add photos, descriptions, specifications and minimum quantities. Review drafts before publishing. Your storefront must be published for buyers to see its products.'],
      ['Follow quote requests', 'Check incoming requests for quotation (RFQs) in your workspace and respond to buyer requirements.'],
    ],
    buyerSteps: [
      ['Create a buyer account', 'Choose Buyer when registering and complete your profile and sourcing needs.'],
      ['Find suppliers', 'Open Suppliers and search by name or filter by category, location, market and verification level.'],
      ['Review profiles and products', 'Open a supplier profile to review capacity, products and verification scope before connecting.'],
      ['Request a quote', 'Use sourcing and quote requests in your workspace to describe your products, quantities and requirements. Track responses in your RFQ list.'],
    ],
    questions: [
      ['Why is my product not publicly visible?', 'Check both storefront and product status. Draft products and products belonging to an unpublished storefront are not visible to buyers.'],
      ['Does membership change verification levels?', 'No. Membership and verification are separate. Verification depends on evidence and review results.'],
      ['Can I edit saved information?', 'Yes. Open your workspace to update your storefront, products and profile. Check the save confirmation after each change.'],
    ],
    account: 'Open my workspace', suppliers: 'Explore suppliers',
  },
}

const roles = ['seller', 'buyer'] as const
type GuideRole = typeof roles[number]

export default function GuidePage() {
  const { locale } = useLocale()
  const t = messages[locale]
  const [role, setRole] = useState<GuideRole>('seller')
  const [page, setPage] = useState(0)
  const [turning, setTurning] = useState<{ from: number; direction: 'next' | 'previous' } | null>(null)
  const vi = locale === 'vi'
  const steps = role === 'seller' ? t.sellerSteps : t.buyerSteps
  const pageNumber = (index: number) => String(index + 1).padStart(2, '0')
  const turnPage = (next: number) => {
    if (turning || next === page || next < 0 || next >= steps.length) return
    setTurning({ from: page, direction: next > page ? 'next' : 'previous' })
    setPage(next)
  }
  const roleSteps = (value: GuideRole) => value === 'seller' ? t.sellerSteps : t.buyerSteps
  const pageContent = (value: GuideRole, index: number, decorative = false) => <>
    <header className="guide-record-heading">
      <span className="guide-record-number" aria-hidden="true">{pageNumber(index)}</span>
      <h2 id={decorative ? undefined : `guide-step-${value}-${index}`}>{roleSteps(value)[index][0]}</h2>
      <p>{t[value]} · {vi ? 'Bước' : 'Step'} {index + 1} / {roleSteps(value).length}</p>
    </header>
    <div className="guide-record-content"><p>{roleSteps(value)[index][1]}</p></div>
    <div className="guide-page-number" aria-hidden="true"><span>VYGO · {guideLabels[locale].toLocaleUpperCase(locale)}</span><span>{pageNumber(index)}</span></div>
  </>
  return <div className="guide-page"><div className="overview-container">
    <h1 className="sr-only">{guideLabels[locale]}</h1>
    <div className="guide-notebook" id="guide-start">
      <aside className="guide-book-cover" aria-label={vi ? 'Mục lục hướng dẫn' : 'Guide contents'}>
        <p className="guide-kicker">{vi ? 'LỘ TRÌNH BẮT ĐẦU' : 'GETTING STARTED'}</p>
        <div className="guide-role-options" role="group" aria-label={vi ? 'Chọn vai trò' : 'Choose your role'}>{(['seller', 'buyer'] as const).map(value => <button type="button" key={value} className="guide-role" aria-pressed={role === value} aria-controls="guide-instructions" onClick={() => { setRole(value); setPage(0); setTurning(null) }}><OverviewIcon name={value === 'seller' ? 'sprout' : 'briefcase'} size={18} /><span>{t[value]}</span></button>)}</div>
        <div className="guide-index-stack">{roles.map(value => <nav key={value} className="guide-index" hidden={role !== value} inert={role !== value} aria-label={vi ? 'Các bước hướng dẫn' : 'Guide steps'}>{roleSteps(value).map(([heading], index) => <button type="button" key={index} aria-pressed={page === index} aria-controls="guide-instructions" disabled={!!turning} onClick={() => turnPage(index)}><span aria-hidden="true">{pageNumber(index)}</span>{heading}<OverviewIcon name="arrow" size={15} /></button>)}</nav>)}</div>
        <a className="guide-faq-link" href="#guide-faq">{t.faq}<OverviewIcon name="arrow" size={16} /></a>
        <div className="guide-colophon" aria-hidden="true"><span>VYGO</span><span>{vi ? 'Gieo kết nối · Gặt giá trị' : 'Rooted in connection · Grown in trust'}</span><OverviewIcon name="sprout" size={15} /></div>
      </aside>
      <div className="guide-page-stack" data-direction={turning?.direction} id="guide-instructions">
        {roles.flatMap(value => roleSteps(value).map(([heading], index) => <section key={`${value}-${heading}`} className="guide-record" hidden={role !== value || page !== index} inert={role !== value || page !== index} aria-labelledby={`guide-step-${value}-${index}`} tabIndex={role === value && page === index ? 0 : -1} onKeyDown={event => {
          if (event.key === 'ArrowRight') { event.preventDefault(); turnPage(page + 1) }
          if (event.key === 'ArrowLeft') { event.preventDefault(); turnPage(page - 1) }
        }}>{pageContent(value, index)}</section>))}
        {turning && <div className="guide-turning-sheet" aria-hidden="true" inert onAnimationEnd={event => { if (event.target === event.currentTarget) setTurning(null) }}>{pageContent(role, turning.from, true)}</div>}
      </div>
    </div>
    <nav className="guide-pagination" aria-label={vi ? 'Lật trang hướng dẫn' : 'Turn guide pages'}>
      <button type="button" disabled={page === 0 || !!turning} onClick={() => turnPage(page - 1)}><OverviewIcon name="arrow" size={17} />{vi ? 'Trang trước' : 'Previous'}</button>
      <span role="status" aria-live="polite">{vi ? 'Trang' : 'Page'} {page + 1} / {steps.length}<small>{t[role]}</small></span>
      <button type="button" disabled={page === steps.length - 1 || !!turning} onClick={() => turnPage(page + 1)}>{vi ? 'Trang sau' : 'Next'}<OverviewIcon name="arrow" size={17} /></button>
    </nav>
    <section className="guide-faq" id="guide-faq" aria-labelledby="guide-faq-title"><div><p className="guide-kicker">VYGO · FAQ</p><h2 id="guide-faq-title">{t.faq}</h2><p className="guide-muted">{vi ? 'Một vài giải đáp giúp bạn sử dụng VYGO thuận tiện hơn.' : 'A few answers to help you get more from VYGO.'}</p></div><div className="guide-faq-list">{t.questions.map(([question, answer]) => <details key={question}><summary>{question}<span className="guide-faq-plus"><OverviewIcon name="plus" size={18} /></span></summary><p>{answer}</p></details>)}</div></section>
    <section className="guide-bottom"><div><h2>{vi ? 'Sẵn sàng bắt đầu cùng VYGO?' : 'Ready to get started with VYGO?'}</h2><p>{vi ? 'Mở khu vực của bạn và thực hiện bước đầu tiên.' : 'Open your workspace and take the first step.'}</p></div><div className="guide-actions"><Link className="button" to="/account">{t.account}<OverviewIcon name="arrow" size={17} /></Link><Link className="text-link" to="/suppliers">{t.suppliers}</Link></div></section>
  </div></div>
}
