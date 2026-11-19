# Đối chiếu hiện trạng và đề xuất triển khai tiếp theo

Ngày rà soát: 11/11/2026. Phạm vi: tài liệu DOC, frontend, backend, migrations, tests và CI trong workspace hiện tại. Đây là đề xuất triển khai, chưa phải quyết định nghiệp vụ được chủ dự án xác nhận.

Cập nhật sau triển khai: catalog, matching, RFQ và Member mô phỏng đã có. Xem [ADR-0005](decisions/ADR-0005-trade-mvp.md). Bản rà soát bên dưới là lịch sử trước triển khai; bước giao dịch tiếp theo vẫn là Offer/Quotation → TradeOrder → Commission.

## 1. Kết luận

Bước tiếp theo nên là **Product Catalog chạy thật**, sau đó triển khai **Purchase Request → Purchase Offer → TradeOrder → Completed → Commission Due**. Tiếp tục nối Matching và RFQ/Quotation vào cùng TradeOrder. Nền onboarding/xác minh đã có đủ thành phần để phục vụ các luồng này; mở rộng OCR/AI chưa giải quyết điểm thiếu lớn nhất là chưa ghi nhận được giao dịch.

Đích nghiệm thu gần nhất: Seller đưa một sản phẩm lên công khai, Guest xem được, Buyer gửi yêu cầu, Seller báo giá, Buyer chấp nhận và hệ thống tạo đúng một TradeOrder có dữ liệu chốt bất biến.

## 2. Cách đối chiếu tài liệu

| Nguồn | Vai trò trong bản rà soát |
| --- | --- |
| `VYGO_Dac_ta_Thiet_ke_ky_thuat_DATN_v1.0.docx` | Thiết kế VYGO: React/API C#/SQL Server, hai luồng mua, commission, acceptance criteria; các mục gắn nhãn đề xuất vẫn là đề xuất |
| `VYBE_Trade_Proposal_FINAL_DaiHocDuyTan.docx` | Tham chiếu Trust Layer, Evidence, Matching, RFQ; stack Blazor/XAF và lịch SIAL trong tài liệu không mô tả dự án hiện tại |
| `vy.txt` | Tầm nhìn nông sản, khách nội địa/quốc tế, song ngữ, mobile, hoa hồng |
| `decisions/ADR-0001` đến `ADR-0004` | Các lựa chọn và điều chỉnh đã được ghi nhận trong dự án; đối chiếu lại code để phân biệt thiết kế với hiện thực |
| `decisions/UPLOAD-OCR-business-check.md`, `certificate-verification-flow.md` | Mô tả luồng OCR/tra cứu và thẩm định chứng chỉ hiện có |
| `decisions/PROPOSAL-seller-verification.md` | Thiết kế rộng hơn; không mặc định mọi entity/endpoint/trạng thái trong đề xuất đều đã tồn tại |
| `verification/`, `design/` | Kết quả các đợt kiểm tra và quy chuẩn giao diện; có nội dung lịch sử đã được thay thế |
| `fixtures/certificates/` | Mẫu phục vụ thử OCR/preview; không dùng làm căn cứ chứng nhận hoặc seed Trust thật |

Chỉ dẫn trong tài liệu được xem là nội dung cần phân tích. Bản rà soát không thực hiện các yêu cầu họp, liên hệ, cài đặt hay triển khai hạ tầng được viết bên trong tài liệu.

## 3. Hiện trạng đã đối chiếu với code

| Phân hệ | Đã có | Phần còn thiếu |
| --- | --- | --- |
| Nền tảng | React/TypeScript/Vite, API nhiều project, EF/SQL Server, migrations, ProblemDetails, health, CI | Deploy demo và diễn tập restore chưa được kiểm chứng trong lần rà soát này |
| Auth | Identity, Buyer/Seller/Admin, JWT, refresh rotation, CSRF cho auth, route guards, ownership | Chưa có xác minh email/reset mật khẩu; đăng ký chỉ cấp một role, chưa có luồng thêm role |
| Public discovery | `/suppliers`, chi tiết nhà cung cấp, tìm không dấu, filter/sort/pagination | Danh bạ nhà cung cấp chưa phải danh mục sản phẩm |
| Seller profile | Lưu nháp/công khai/ẩn, rowversion, Trust Profile có phạm vi và hạn | Onboarding và hồ sơ biên tập công khai còn hai nơi cập nhật thông tin |
| Buyer onboarding | Nhu cầu và tiêu chí lưu server, khôi phục nháp | Workspace mới tạo link lọc danh bạ theo category/cấp; chưa có scoring và lý do matching |
| Seller onboarding | Hồ sơ, sản phẩm, file private, hoàn tất L0/L1, gửi L2, autosave/version | Sản phẩm nằm trong JSON onboarding; chưa có Product/SKU/query công khai |
| Verification | Admin đối chiếu và duyệt L1; L2 Admin kiểm tra từng chứng chỉ, bằng chứng nguồn/hash; bổ sung, thu hồi, hết hạn và lịch sử | Chưa mở cấp L3 thật, chưa có job hết hạn/nhắc hạn; queue lấy tối đa 200 case |
| OCR doanh nghiệp | OCR local, tra cứu theo MST đọc từ tài liệu, so sánh MST/tên/địa chỉ, cache và progress | Chưa có job bền vững; nguồn tra cứu là adapter giao diện web, không phải API có SLA |
| OCR chứng chỉ | Trích xuất gợi ý; Admin đối chiếu nguồn và lưu bằng chứng | Chưa có registry tự động hoặc Risk Score đầy đủ |
| Giao dịch | Chưa có module nghiệp vụ tương ứng trong entity/controller/router | Catalog, PR/Offer, RFQ/Quotation, TradeOrder, Commission, Dispute, thông báo giao dịch |

Căn cứ code chính:

- [Routes](../VYGO_FE/src/app/App.tsx), [workspace](../VYGO_FE/src/features/workspace/pages/WorkspacePage.tsx), [nhu cầu Buyer](../VYGO_FE/src/features/onboarding/components/BuyerSetupSummary.tsx).
- [Schema hiện có](../VYGO_BE/VYGO_BE/Shared/Persistence/VygoDbContext.cs), [model onboarding/case](../VYGO_BE/VYGO_BE/Features/Onboarding/Models/OnboardingRecord.cs).
- [Hoàn tất và xét duyệt](../VYGO_BE/VYGO_BE/Features/Onboarding/Services/OnboardingService.cs), [hồ sơ công khai](../VYGO_BE/VYGO_BE/Features/Suppliers/Services/SupplierService.cs).
- [UI kiểm tra giấy tờ](../VYGO_FE/src/features/onboarding/components/BusinessDocumentCheck.tsx), [bộ đối chiếu](../VYGO_BE/VYGO_BE/Features/Onboarding/Services/BusinessDocumentVerifier.cs), [review chứng chỉ](../VYGO_BE/VYGO_BE/Features/Onboarding/Services/CertificateVerificationService.cs).

## 4. Luồng thực tế hiện tại

```mermaid
flowchart TD
    G[Guest] --> D[Danh bạ và Trust Profile công khai]
    G --> A[Đăng ký hoặc đăng nhập]
    A --> B[Buyer onboarding: nhu cầu và tiêu chí]
    B --> W[Buyer workspace]
    W --> D
    A --> S[Seller onboarding: doanh nghiệp, sản phẩm, tài liệu]
    S --> O[Upload private, OCR và đối chiếu hỗ trợ]
    O --> C[Backend xác nhận hoàn tất]
    C --> L0[L0 khi không có bộ giấy tờ cơ bản]
    C --> L1[L1 chờ Admin đối chiếu và duyệt]
    L1 --> Q[L2 chờ Admin nếu có chứng chỉ]
    Q --> R[Đối chiếu nguồn và lưu bằng chứng]
    R --> V[Duyệt, yêu cầu bổ sung hoặc từ chối]
    C --> P[Seller kiểm tra và chủ động công khai hồ sơ]
    P --> D
```

OCR không trực tiếp nâng Trust. L1 chỉ được cấp sau khi Admin đối chiếu giấy tờ cơ bản và phê duyệt theo ADR-0006; nộp giấy tờ không tự tăng Trust. Bản scan chỉ dành cho owner/Admin; hoàn tất onboarding không tự công khai hồ sơ hay sản phẩm.

## 5. Việc nên xử lý cùng bước kế tiếp

1. **Làm rõ bàn giao từ onboarding sang gian hàng.** `CompleteAsync` chỉ khởi tạo thông tin SellerProfile khi chưa có; sửa onboarding không đồng bộ toàn bộ hồ sơ công khai. Cần hành động “Kiểm tra gian hàng” và “Quản lý sản phẩm”, kèm quy tắc trường nào là dữ liệu pháp lý, trường nào chỉ để hiển thị.
2. **Tách đường phục vụ ảnh sản phẩm.** Ảnh hiện upload qua cùng `PrivateAttachment` với giấy tờ; Guest không đọc được. Tạo media dành cho catalog, chỉ phục vụ ảnh của listing được phép công khai; không mở public endpoint đọc giấy tờ. Ảnh đưa từ nháp sang catalog cần kiểm tra nội dung, ownership và tạo bản phục vụ web.
3. **Thống nhất phân loại hộ kinh doanh.** `OnboardingService` đang map `household` thành `SellerType.Farmer`, nhưng điều kiện L1 phân biệt `farmer` và `household` trong JSON. Cần chốt cách lưu/phân loại để filter và policy không hiểu khác nhau; đây là điểm cần thống nhất nghiệp vụ trước khi đổi dữ liệu.
4. **Sửa nhãn vượt phạm vi hiện có.** `certificateUpgradeBadge` trong `sellerOnboardingMessages.ts` vẫn là “Nâng hạng L2 / L3”, được dùng ở bước chứng chỉ; backend hiện chỉ suy ra L0/L1/L2. Nên ghi đúng L2 và đánh dấu L3 là định hướng khi giới thiệu.
5. **Cập nhật bản đồ trạng thái tài liệu.** README còn ghi chưa có OCR dù code đã có; phần số lượng migration và một số ghi chép auth/onboarding đã cũ. Bổ sung mục “hiện hành/lịch sử” để task sau không triển khai lại phần đã xong.

Đây là các phát hiện từ đọc code; chỉ các kết quả trong phần kiểm chứng bên dưới đã được chạy lại. Không mặc định các điểm trên đều đã được tái hiện bằng trình duyệt.

## 6. Thứ tự triển khai đề xuất

| Đợt | Phạm vi | Điều kiện hoàn tất |
| --- | --- | --- |
| 04 — Catalog | Product, ảnh, category/market, quản lý Seller và trang public | Đăng/sửa/ẩn thật; Guest chỉ thấy Published; không lộ giấy tờ |
| 05 — Giao dịch đầu tiên | PurchaseRequest, Offer phiên bản, accept tạo TradeOrder Confirmed | Hai tài khoản thực hiện xuyên suốt; accept đồng thời chỉ có một Order |
| 06 — Hoàn tất và commission | Timeline giao nhận, completion, dispute/cancel cơ bản, commission ledger | Completed hợp lệ sinh đúng một Commission Due; Disputed không hoàn tất tùy tiện |
| 07 — Matching và RFQ | Gợi ý có lý do, RFQ nhiều dòng, Quotation phiên bản, accept | Quotation hợp lệ đi vào cùng TradeOrder; không nhận bản đã bị thay thế |
| 08 — Nghiệm thu demo | Tích hợp E2E, dataset demo, deploy, backup/restore, vận hành | Chạy đủ hai nhánh nội địa/quốc tế, có báo cáo kiểm thử và hướng dẫn bàn giao |

Mỗi đợt phải có API, UI, SQL persistence và kiểm thử nghiệp vụ tương ứng. Đây là thứ tự theo phụ thuộc, không phải cam kết số ngày. Khi nguồn lực hạn chế, chia nhỏ đợt 05 thành tạo yêu cầu, phản hồi, rồi accept; giữ đích cuối là một giao dịch chạy thật.

### Đợt 04: backlog có thể bắt đầu ngay

- **CAT-01 — Model và migration:** `Product`, `ProductImage`, `ProductMarket`; liên kết SellerProfile hiện có, tái sử dụng taxonomy khi phù hợp. Có ID, tên Việt/Anh, đơn vị, giá tham khảo tùy chọn, currency, MOQ, năng lực/số lượng tự khai, trạng thái, thời điểm và RowVersion. Năng lực tháng không tự biến thành tồn kho sẵn có.
- **CAT-02 — Nhập từ onboarding:** thao tác tường minh đưa các sản phẩm đã khai thành Product Draft. Khóa liên kết SellerProfile + ID sản phẩm nguồn để chạy lại không tạo trùng; không tự ghi đè sản phẩm đã được biên tập. Dữ liệu thiếu như đơn vị/giá cần được Seller xem lại, không tự suy đoán.
- **CAT-03 — Seller API/UI:** `/seller/products`, tạo/sửa/ẩn/công khai; owner lấy từ token, stale version trả 409. Điều kiện công khai cần xét cả trạng thái gian hàng; gian hàng bị ẩn/đình chỉ không để lọt sản phẩm qua URL trực tiếp.
- **CAT-04 — Public API/UI:** `/products`, `/products/:id`; tìm kiếm, filter/sort/pagination trong URL, trạng thái loading/empty/error, Việt/Anh và mobile. Trang supplier hiển thị các Product đã Published của nhà cung cấp.
- **CAT-05 — Ảnh:** endpoint/media riêng, ảnh web đã xử lý; chỉ public đúng ảnh catalog theo quyền hiển thị. Không dùng URL tài liệu private làm ảnh công khai.
- **CAT-06 — Nghiệm thu:** Seller A không sửa sản phẩm B; Guest không đọc Draft; ẩn gian hàng/listing thì URL trực tiếp không còn trả nội dung; nhập lại không trùng; sửa xung đột bị chặn; không có scan giấy tờ trong public response.

API gợi ý: `GET /api/v1/products`, `GET /api/v1/products/{id}`, `GET/POST /api/v1/seller/products`, `PUT /api/v1/seller/products/{id}` và action công khai/ẩn có ExpectedVersion. Đây là hợp đồng đề xuất cho module mới, không phải endpoint hiện có.

### Đợt 05–06: các bất biến cần thiết kế ngay

- Một PR dành cho một sản phẩm; seller phản hồi bằng Offer tường minh, buyer chấp nhận mới tạo Order. Giá catalog chỉ tham khảo.
- Offer có Version, ValidUntil; bản đã hết hạn/được thay thế không thể accept. PR/Offer/Order đều kiểm tra quyền và trạng thái ở backend.
- Accept cần transaction, RowVersion, Idempotency-Key và unique constraint; không chỉ disable nút ở frontend. Chống tạo hai Order từ các Offer khác nhau của cùng PR; sau này áp dụng tương tự cho các Quotation của cùng RFQ.
- Order giữ snapshot hàng/đơn vị/số lượng/tiền/điều kiện và tỷ lệ commission. Thay Product không đổi giao dịch đã chốt.
- Thiết kế FK nguồn theo đặc tả §10.2: nguồn PurchaseOffer hoặc Quotation, ràng buộc đúng một nguồn và unique phù hợp; triển khai nhánh Quotation khi thêm RFQ, không tạo module giả trước.
- Completed là xác nhận nghiệp vụ hợp lệ; không đồng nghĩa đã thanh toán ngoài hệ thống. Commission Due và payment đối soát là hai sự kiện riêng, có unique OrderId và lịch sử điều chỉnh.

### Đợt 07: matching có dữ liệu thật

Matching trả `reasons` và `missingInformation`, dùng category/specs, thị trường tự khai, Trust còn hiệu lực và MOQ/năng lực. Cần thứ tự ổn định, phiên bản quy tắc và giải thích nguồn dữ liệu. Không hiển thị thị trường tự khai thành “đủ điều kiện xuất khẩu”, không cho điểm đầy đủ khi thiếu dữ liệu.

Sau đó nối RFQ 1–N dòng đến một Seller trong phạm vi đề xuất P0; Quotation có phiên bản và hạn, Buyer accept vào cùng TradeOrder. Workspace Buyer/Seller có danh sách yêu cầu/báo giá/đơn thay cho các thẻ trạng thái trống hiện tại.

## 7. Các quyết định cần chốt đúng thời điểm

Các mục sau không chặn việc xây Catalog; cần được xác nhận trước khi triển khai nghiệp vụ phụ thuộc:

| Quyết định | Đề xuất để xem xét |
| --- | --- |
| D-02: Buyer đồng thời Seller | Giữ đăng ký một role hiện tại; nếu cần đa vai trò, bổ sung luồng cấp role và chọn workspace; vẫn chặn tự mua |
| D-03: RFQ gửi bao nhiêu Seller | Một Seller/RFQ cho bản đầu |
| D-04: hạn yêu cầu/báo giá | Cấu hình; 72 giờ chỉ là ví dụ trong đặc tả |
| D-05: ý nghĩa giá catalog | Tham khảo; Offer/Quotation là giá chốt |
| D-06/D-07: cơ sở/tỷ lệ commission | Đề xuất loại phí giao hàng khỏi cơ sở tính; tỷ lệ phải cấu hình, 3% chỉ demo khi chưa được chốt |
| D-09/D-13: completion và dispute | Không tự hoàn tất vô điều kiện; cần xác nhận và quy trình Admin xử lý tranh chấp |
| D-11: L1 nông dân, phân loại hộ kinh doanh | Tiếp tục L0 cho nông dân cho đến khi có tiêu chí; thống nhất taxonomy trước khi mở rộng policy |
| L3 thật | Chỉ mở khi có tiêu chí và bằng chứng tham chiếu; chưa dùng số lượng chứng chỉ để suy ra L3 |

## 8. Việc vận hành cần đi cùng mốc deploy

- Kho file bền vững, cấu hình đường dẫn/backup; kiểm tra phục hồi cả SQL và file liên quan. Public product media tách quyền truy cập với evidence.
- Đóng gói Python, script OCR và mô hình ngôn ngữ đúng môi trường; test OCR unavailable/lookup unavailable vẫn giữ luồng thủ công.
- Nếu chuyển OCR sang worker: lưu job/result bền vững thay cho progress trong process và sidecar JSON phụ thuộc ổ đĩa local. Chỉ cần đầu tư trước khi nhu cầu vận hành yêu cầu, không chặn Catalog.
- Job hết hạn/nhắc hạn và dọn file nháp có retention; giữ tài liệu đã nộp làm bằng chứng. Hiện đã có tính hết hạn khi đọc, không triển khai lại từ đầu.
- API audit hiện không có sửa/xóa quyết định; chưa thấy cấu hình Temporal hoặc cơ chế cấm sửa audit ở DB trong mã đã đọc. Nếu mục tiêu bàn giao yêu cầu bảo vệ ở tầng DB, bổ sung quyền DB/cơ chế ghi audit phù hợp và kiểm thử.
- CI hiện build FE và build/test BE; thêm lint và E2E dùng API thật trên database riêng. Browser smoke mock API hiện có hữu ích cho UI nhưng không thay thế kiểm thử xuyên suốt FE/API/SQL.

Các mở rộng AI Risk Score, Provider, Membership, marketing và thanh toán thật giữ trong backlog sau khi hai nhánh giao dịch P0 ổn định.

## 9. Kiểm chứng chạy lại trong lần rà soát

| Lệnh | Kết quả |
| --- | --- |
| `npm run build` tại VYGO_FE | Đạt; cảnh báo JS chunk chính trên 500 kB. Lần đầu bị sandbox chặn spawn EPERM; chạy lại ngoài sandbox thành công |
| `npm run lint` tại VYGO_FE | Exit 0; còn 20 warning về React purity/effect/dependency/exports và regex |
| `dotnet build VYGO_BE/VYGO_BE.sln --configuration Release --no-restore -m:1 -nr:false -p:UseSharedCompilation=false` | Đạt, 0 warning/error |
| `dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --configuration Release --no-build --no-restore -m:1 --logger 'console;verbosity=minimal'` | 94/94 đạt, 0 skip; fixture sử dụng database test có tên ngẫu nhiên riêng |

Không chạy lại trình duyệt, không kiểm chứng tra cứu nguồn ngoài trực tiếp hoặc môi trường hosting trong lần này. Không sửa mã nghiệp vụ và không áp dụng migration vào database VYGO chính; kết quả test không có nghĩa các module giao dịch chưa tồn tại đã được kiểm thử.
