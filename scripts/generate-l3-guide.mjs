import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

// Regenerate the public PDFs after updating this versioned guide source.
const root = fileURLToPath(new URL('..', import.meta.url))
const output = path.join(root, 'VYGO_FE/public/guides')
const scratch = path.join(root, '.local/l3-guide-build')
await mkdir(output, { recursive: true })
await mkdir(scratch, { recursive: true })
const guides = {
  vi: {
    title: 'Hướng dẫn chuẩn bị hồ sơ L3', subtitle: 'Thẩm định giao dịch và tham chiếu đối tác',
    pages: [
      `<h2>L3 xác minh điều gì?</h2><p>L3 ghi nhận bằng chứng giao dịch và kết quả tham chiếu đối tác đã được kiểm tra cho một nhóm hàng và một quốc gia cụ thể. L3 không bảo lãnh giao dịch hoặc chất lượng mọi lô hàng, không bao phủ toàn bộ sản phẩm hay thị trường của doanh nghiệp.</p>
      <h2>Trước khi tạo hồ sơ</h2><ul><li>Có hồ sơ người bán và L1, L2 còn hiệu lực của cùng chủ thể pháp lý.</li><li>Chọn một nhóm hàng, quốc gia và phạm vi đề nghị xác minh. Giao dịch trong nước sử dụng quốc gia Việt Nam.</li><li>Chuẩn bị tên pháp nhân đối tác, website nếu có, người liên hệ, chức vụ và email công việc. Chỉ cung cấp thông tin và tài liệu khi có quyền sử dụng.</li></ul>
      <h2>Chứng từ cần chuẩn bị</h2><table><tr><th>Loại giao dịch</th><th>Bộ bằng chứng</th></tr><tr><td>Xuất khẩu</td><td>Vận đơn (Bill of Lading) và giấy chứng nhận xuất xứ (C/O).</td></tr><tr><td>Trong nước</td><td>Hợp đồng hoặc đơn mua hàng, kèm bằng chứng giao nhận.</td></tr><tr><td>Đơn trên VYGO</td><td>Chọn đơn đã hoàn tất thuộc doanh nghiệp, đúng loại giao dịch; bổ sung bộ chứng từ tương ứng ở trên. Đơn hoàn tất không tự động được cấp L3.</td></tr></table>
      <h2>Quy cách tệp</h2><p>PDF, PNG hoặc JPEG; tối đa 15 MB/tệp. Hai tài liệu phải khác nội dung, rõ và đọc được. Có thể che giá, nhưng giữ đủ chủ thể, số/ngày chứng từ và thông tin giao dịch để đối chiếu. Tệp phải được quét sạch trước khi dùng xét duyệt.</p>`,
      `<h2>Cách gửi hồ sơ trên VYGO</h2><ol><li>Vào <b>Hồ sơ xác minh → L3 · Giao dịch → Tạo hồ sơ L3</b>.</li><li>Điền nhóm hàng, quốc gia, nguồn và loại giao dịch, số tham chiếu, ngày giao dịch, phạm vi đề nghị và thông tin liên hệ đối tác.</li><li>Tải lên rồi chọn các chứng từ đúng loại; xác nhận quyền cung cấp dữ liệu. Dùng <b>Lưu nháp</b> để tiếp tục sau.</li><li>Kiểm tra nội dung rồi chọn <b>Gửi thẩm định</b> khi các điều kiện tiếp nhận đã đáp ứng.</li></ol>
      <h2>VYGO thẩm định như thế nào?</h2><p>Admin đối chiếu chủ thể pháp lý, giao dịch, nhóm hàng, quốc gia và liên hệ đối tác qua nguồn độc lập để xác nhận tham chiếu. Admin có cả hai quyền có thể thẩm định rồi phê duyệt trong hai bước riêng. Việc cấp L3 dựa trên bằng chứng đã kiểm tra; không suy ra tự động từ tài liệu tải lên hoặc đơn hàng hoàn tất.</p>
      <h2>Theo dõi và bổ sung</h2><p>Hồ sơ lần lượt có thể ở trạng thái Nháp, Chờ thẩm định, Đang thẩm định, Chờ phê duyệt và Đã cấp. Nếu được yêu cầu bổ sung, mở hồ sơ, đọc yêu cầu và tạo bản bổ sung để gửi lại. Giữ nội dung thống nhất với chứng từ và thông tin đối tác.</p>
      <h2>Thời hạn và phạm vi được cấp</h2><p>Mỗi phạm vi gồm nhóm hàng và quốc gia, có thời hạn riêng tối đa 12 tháng từ ngày duyệt và không vượt hạn L1/L2. Mốc tham khảo: giao dịch tối đa 24 tháng, tham chiếu tối đa 90 ngày; áp dụng chính sách tại thời điểm nộp.</p><p>Một doanh nghiệp có thể có nhiều phạm vi L3, nhưng chỉ một hồ sơ đang xử lý. Tạo hồ sơ mới cho phạm vi khác; gia hạn giữ nhóm hàng/quốc gia và cần bằng chứng cập nhật. Hết hạn một phạm vi không làm mất các phạm vi độc lập; lịch sử vẫn được giữ.</p><p>VYGO nhắc gia hạn khi còn 60 và 30 ngày. Buyer được ưu tiên phạm vi khớp nhu cầu và có thể chọn chỉ tìm phạm vi L3 khớp nhóm hàng và nơi giao.</p>
      <aside>Nếu chưa thể gửi hoặc cấp L3, bạn vẫn có thể chuẩn bị và lưu nháp khi chức năng tạo hồ sơ đang mở. Nếu thiếu L1/L2, hoàn tất xác minh trước. Các điều kiện vận hành còn lại do VYGO xử lý.</aside>`
    ],
  },
  en: {
    title: 'Preparing your L3 application', subtitle: 'Trade evidence and partner reference verification',
    pages: [
      `<h2>What does L3 verify?</h2><p>L3 records reviewed trade evidence and partner references for a specific product category and country. It does not guarantee transactions or the quality of every shipment and does not cover all products or markets of a business.</p>
      <h2>Before creating an application</h2><ul><li>Have a seller profile and valid L1 and L2 approvals for the same legal entity.</li><li>Select one category, country and requested scope. Domestic trade uses Vietnam as the country.</li><li>Prepare the partner’s legal name, website if available, contact person, role and business email. Only provide documents and personal information you are entitled to share.</li></ul>
      <h2>Documents to prepare</h2><table><tr><th>Trade type</th><th>Evidence required</th></tr><tr><td>Export</td><td>Bill of Lading and Certificate of Origin (C/O).</td></tr><tr><td>Domestic</td><td>Agreement or purchase order, plus delivery evidence.</td></tr><tr><td>VYGO order</td><td>Select your business’s completed order of the matching trade type and provide the corresponding documents above. Completed orders do not automatically qualify for L3.</td></tr></table>
      <h2>File requirements</h2><p>PDF, PNG or JPEG, up to 15 MB per file. The two documents must have different contents and be legible. Prices may be redacted; keep entity details, document numbers/dates and trade information visible for comparison. Files must pass scanning before supporting a review.</p>`,
      `<h2>Submitting on VYGO</h2><ol><li>Go to <b>Verification → L3 · Trade → New L3 application</b>.</li><li>Enter the category, country, trade source and type, reference number, date, requested scope and partner contact details.</li><li>Upload and select the appropriate evidence, then confirm your permission to share the data. Use <b>Save draft</b> to continue later.</li><li>Check your entries and choose <b>Submit for review</b> once submission requirements are met.</li></ol>
      <h2>How is the application reviewed?</h2><p>An Admin checks the legal entity, trade, category and country, and verifies the partner reference through an independent source. An Admin with both permissions can review and then approve in two separate steps. L3 depends on reviewed evidence, not automatic conclusions from uploaded documents or completed orders.</p>
      <h2>Tracking and corrections</h2><p>Applications may move through Draft, Submitted, Under review, Awaiting approval and Granted. If changes are requested, open the application, read the request and create a revision for resubmission. Keep your entries consistent with the evidence and partner information.</p>
      <h2>Validity and granted scope</h2><p>Each scope covers a category and country, with its own validity of up to 12 months from approval, capped by L1/L2 validity. Reference settings: trades up to 24 months old and reference checks up to 90 days old; the policy at submission applies.</p><p>Multiple scopes are possible, with one application in progress at a time. Create a new application for another scope. Renewals keep the category/country and require updated evidence. Expiry of one scope leaves independent scopes valid; history is retained.</p><p>VYGO reminds sellers at 60 and 30 days before expiry. Matching scopes rank first; buyers can choose to require L3 coverage for their category and destination.</p>
      <aside>If submission or issuance is unavailable, you can prepare and save a draft while application creation is enabled. Complete missing L1/L2 verification first. VYGO handles other operational requirements.</aside>`
    ],
  },
}
for (const [locale, guide] of Object.entries(guides)) {
  const html = `<!doctype html><html lang="${locale}"><meta charset="utf-8"><title>${guide.title} — VYGO</title><style>
  @page { size: A4; margin: 17mm 18mm; } * { box-sizing: border-box; } body { margin: 0; font: 10.5pt/1.55 'Segoe UI', Arial, sans-serif; color: #183f30; } .page + .page { break-before: page; } header { border-bottom: 2px solid #185b45; padding-bottom: 12px; margin-bottom: 18px; } .brand { font-size: 12pt; font-weight: 700; letter-spacing: 2px; color: #185b45; } h1 { font-size: 22pt; line-height: 1.2; margin: 8px 0; } header p { color: #4e6554; margin: 0; } h2 { font-size: 12pt; margin: 17px 0 7px; } p { margin: 6px 0; } ul, ol { padding-left: 21px; margin: 6px 0; } li { margin-bottom: 6px; } table { border-collapse: collapse; width: 100%; font-size: 10pt; } td, th { padding: 9px; border: 1px solid #cbd9c1; text-align: left; vertical-align: top; } th { background: #f1f5ec; } td:first-child { width: 25%; } aside { padding: 10px 12px; border-left: 3px solid #185b45; background: #f1f5ec; margin-top: 14px; font-size: 10pt; } footer { border-top: 1px solid #cbd9c1; margin-top: 18px; padding-top: 8px; color: #4e6554; font-size: 9pt; } </style>
  ${guide.pages.map((body, i) => `<section class="page"><header><div class="brand">VYGO · L3</div><h1>${i === 0 ? guide.title : (locale === 'vi' ? 'Gửi hồ sơ & theo dõi kết quả' : 'Submission & review')}</h1><p>${guide.subtitle}</p></header>${body}<footer>VYGO · ${locale === 'vi' ? 'Hướng dẫn người dùng · Cập nhật' : 'User guide · Updated'} 26/11/2026 · ${i + 1}/2</footer></section>`).join('')}</html>`
  const source = path.join(scratch, `l3-${locale}.html`)
  const target = path.join(output, `l3-verification-${locale}.pdf`)
  await writeFile(source, html)
  const browser = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless', '--disable-gpu', '--no-first-run', '--no-pdf-header-footer', `--user-data-dir=${path.join(scratch, `chrome-${locale}`)}`, `--print-to-pdf=${target}`, pathToFileURL(source).href], { windowsHide: true, stdio: 'ignore' })
  await new Promise((resolve, reject) => { browser.on('error', reject); browser.on('exit', code => code === 0 ? resolve() : reject(new Error(`Chrome exited ${code}`))) })
  const pdf = await readFile(target)
  if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error(`Invalid PDF: ${target}`)
  console.log(`${locale}: ${target} (${pdf.length} bytes)`)
}
