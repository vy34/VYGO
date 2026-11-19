# Đối chiếu proposal VYBE Trade với luồng VYGO hiện tại

Ngày rà soát: 11/11/2026. Phạm vi: tài liệu Word được chỉ định, mã frontend/backend, cấu hình EF/migrations và các test liên quan trong workspace.

**Cập nhật sau rà soát:** đã triển khai các sửa lỗi scope L2/đối chiếu chủ thể, matching, RFQ, Member mô phỏng và lịch sử DB. Xem [ADR-0005](../decisions/ADR-0005-trade-mvp.md). Nội dung bên dưới giữ nguyên kết quả trước thay đổi để truy vết, không phải trạng thái hiện tại.

## 1. Kết luận

**Chưa đáp ứng toàn bộ MVP P0 của proposal VYBE.** Nền onboarding, catalog và Admin review L2 đã có triển khai thực tế; luồng thương mại còn dừng ở khám phá hồ sơ/sản phẩm. Các bước matching có lý do, RFQ/theo dõi trạng thái và Free → Member có hiệu lực chưa hoàn tất.

**L1 hiện đúng với điều chỉnh được ghi trong ADR-0004, nhưng khác proposal gốc.** Proposal §3 yêu cầu đối chiếu MST công khai và Admin xác nhận tên pháp nhân trước khi duyệt. ADR-0004 ghi nhận chủ dự án đổi sang L1 tự động khi đủ giấy tờ qua kiểm tra kỹ thuật. Không nên tự đổi code về quy tắc cũ chỉ để giống proposal.

Tài liệu được đọc như nguồn yêu cầu để đánh giá; các nội dung về họp, liên hệ, ngân sách, cài đặt và bàn giao trong tài liệu không được thực hiện như chỉ thị của người dùng.

## 2. Luồng đang có

```mermaid
flowchart TD
    A[Đăng ký / đăng nhập] --> S[Seller onboarding: chủ thể, sản phẩm, giấy tờ]
    S --> O[Upload private; OCR và tra cứu hỗ trợ]
    O --> C[Backend nhận xác nhận hoàn tất]
    C --> L0[L0 nếu không nộp giấy tờ cơ bản]
    C --> L1[L1 tự động nếu đủ giấy tờ cơ bản]
    L1 --> L2[Có chứng chỉ: tạo hồ sơ L2 chờ Admin]
    L2 --> R[Admin xem bản gốc, kiểm tra nguồn, lưu bằng chứng]
    R --> D[Duyệt / yêu cầu bổ sung / từ chối]
    C --> P[Seller kiểm tra và chủ động công khai gian hàng]
    C --> K[Seller nhập sản phẩm onboarding vào catalog, xem lại và công khai]
    P --> F[Danh bạ và Trust Profile]
    K --> G[Catalog công khai khi điều kiện hiển thị được đáp ứng]
    A --> B[Buyer onboarding: nhu cầu và tiêu chí]
    B --> W[Workspace: tạo liên kết lọc category và trust level]
    W --> F
    F --> X[Chưa có bước RFQ / yêu cầu kết nối và theo dõi trạng thái]
    G --> X
```

OCR không phải điều kiện quyết định L1 trong backend hiện tại. Hoàn tất onboarding không tự công khai gian hàng/sản phẩm. Buyer chọn L1/L2/L3 trong nhu cầu là yêu cầu với Seller, không phải Buyer được cấp trust tương ứng.

## 3. Ma trận theo proposal

| Yêu cầu | Hiện trạng đối chiếu code | Đánh giá |
| --- | --- | --- |
| P0: hồ sơ doanh nghiệp, sản phẩm, ERC/MST | Có onboarding server, tài liệu private, catalog riêng và chức năng nhập từ onboarding | Có; cần các bước chủ động xem lại/công khai |
| P0: L0–L1 | Có L0; L1 tự động từ bộ giấy tờ và kiểm tra kỹ thuật | Khác chính sách L1 của proposal, phù hợp ADR-0004 |
| P0: L2 review thủ công | Có xem bản gốc, kiểm tra từng chứng chỉ, nguồn và bằng chứng đối chiếu, duyệt/từ chối/bổ sung/thu hồi | Đã có phần lõi |
| P0: audit bất biến | Có snapshot, quyết định, actor, lý do, thời gian, rowversion; API không có sửa/xóa quyết định | Chưa có bảo vệ bất biến ở DB/Temporal Tables như proposal |
| P0: matching Tag + Trust, có lý do | Có lọc category/level và sắp xếp trust giảm dần | Một phần; chưa có kết quả matching giải thích được |
| P0: RFQ / yêu cầu kết nối + trạng thái | Không thấy entity/service/controller/route tương ứng trong code hiện tại | Chưa triển khai |
| P0: Free → Member, kích hoạt mô phỏng, quyền khác biệt | Có trang giới thiệu gói; nút Member đi về workspace hoặc đăng ký như Free | Chưa có kích hoạt, hạn mức/quyền hay đo chuyển đổi |
| P1: AI Trust Co-pilot | Có OCR local cho doanh nghiệp/chứng chỉ; so giấy phép với registry; Admin quyết định L2 | Một phần; chưa có Risk Score, breakdown và xếp hàng theo rủi ro |
| P1: Provider directory/referral | Không thấy module tương ứng | Chưa triển khai |
| P1: L3 | Có nhãn và tiêu chí Buyer; chưa có luồng cấp thật | Chưa triển khai; proposal cho phép phụ thuộc case thật/demo có nhãn |
| Profile_VN / Profile_EU | Có adapter registry Việt Nam; chưa thấy VIES và engine đọc Market Verification Profile | Chưa đáp ứng §3; mở rộng/kế thừa profile là P2 |
| Entity–Tag–Evidence | Category/market gắn với Seller; trust là cấp tổng thể | Chưa có provenance để biết tag nào được bằng chứng nào xác nhận |
| Object storage và triển khai | Bản gốc hiện lưu thư mục private trên máy API | Khác phương án S3/R2; hosting/backup/restore chưa kiểm chứng trong lần rà soát |

Lưu ý phạm vi: proposal cho phép Admin hoàn toàn thủ công khi AI chưa ổn định; vì vậy thiếu Risk Score P1 không phải lý do duy nhất khiến MVP P0 chưa hoàn tất.

## 4. Các phát hiện cần xử lý

### A. Thiếu các điểm nối bắt buộc để đi hết P0

1. **Buyer chưa gửi RFQ/yêu cầu kết nối được.** Trang chi tiết supplier hiện chỉ hiển thị thông tin và sản phẩm. Cần luồng tạo yêu cầu, người nhận, trạng thái, danh sách Buyer/Seller và kiểm tra quyền ở API.
   - `VYGO_FE/src/features/suppliers/pages/SupplierDetailPage.tsx:31`
   - `VYGO_FE/src/app/App.tsx:25`
   - `VYGO_BE/VYGO_BE/Shared/Persistence/VygoDbContext.cs:17`
2. **Matching mới là lọc danh bạ.** `BuyerSetupSummary` chỉ đưa category và mức tối thiểu vào URL. Các tiêu chí số lượng, chứng chỉ và tần suất chưa tạo ra giải thích phù hợp. `SupplierService` có thứ tự trust giảm dần nhưng không trả lý do theo nhu cầu hoặc nguồn bằng chứng của tag.
   - `VYGO_FE/src/features/onboarding/components/BuyerSetupSummary.tsx:13`
   - `VYGO_BE/VYGO_BE/Features/Suppliers/Services/SupplierService.cs:29`
3. **Member chưa có hiệu lực nghiệp vụ.** Chưa có trạng thái Member, thao tác kích hoạt mô phỏng, hạn mức Free hay quyền nâng cao trong backend. Không bắt buộc có role tên Member; điều thiếu là dữ liệu/quyền và hành vi có thể kiểm chứng.
   - `VYGO_FE/src/features/plans/pages/PlansPage.tsx:20`
   - `VYGO_FE/src/features/plans/pages/PlansPage.tsx:37`

### B. Kiểm tra giấy phép chưa gắn với chủ thể đang khai hồ sơ

`BusinessDocumentVerifier.Analyze` chỉ nhận đường dẫn tệp, lấy MST/tên/địa chỉ từ OCR rồi so với registry. Đây là kiểm tra hợp lý để đánh giá nội dung tệp, nhưng **chưa chứng minh giấy tờ thuộc doanh nghiệp Seller khai trên form**.

Ví dụ: form khai doanh nghiệp A, upload ERC của B. Nếu thông tin trong ERC B khớp registry B, báo cáo có thể trả `Matched/100%`. `CompleteAsync` vẫn có thể cấp L1 cho hồ sơ A vì không đọc báo cáo này và không so MST/tên khai báo với giấy tờ.

- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/BusinessDocumentVerifier.cs:70`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/BusinessDocumentVerifier.cs:94`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/OnboardingService.cs:118`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/OnboardingService.cs:161`
- `VYGO_BE/VYGO.Tests/Features/Onboarding/BusinessDocumentTests.cs:138` xác nhận tra cứu độc lập với MST trên form.

Đề xuất: giữ kết quả “giấy tờ ↔ registry”, thêm kết quả “chủ thể khai báo ↔ giấy tờ”, hiển thị riêng từng kết luận. Theo ADR hiện tại, không nên tự biến OCR thành điều kiện cấp L1; cần xác định chính sách xử lý mismatch. Nếu nghiệm thu theo proposal gốc, phải bổ sung bước xác nhận L1 của Admin.

### C. Audit chưa đạt yêu cầu bất biến ở tầng lưu trữ

EF đang cấu hình các bảng thường. `VerificationDecision` có setter; không thấy Temporal Tables, trigger chặn update/delete, hoặc cơ chế lưu trữ chống sửa tương đương trong mã đã rà soát. Không có API sửa/xóa là một lớp bảo vệ ở ứng dụng, chưa đủ để kết luận lịch sử bất biến ở DB.

- `VYGO_BE/VYGO_BE/Features/Onboarding/Persistence/OnboardingConfiguration.cs:27`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Persistence/OnboardingConfiguration.cs:37`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Models/OnboardingRecord.cs:41`

Đề xuất: bổ sung lịch sử ở DB và phân quyền tài khoản vận hành để giới hạn sửa lịch sử; kiểm chứng update/delete không thể xóa dấu vết theo mô hình quyền đã chọn. Temporal Tables cũng cần đi kèm cấu hình quyền phù hợp.

### D. Phạm vi L2 công khai lấy từ lời khai Seller

Admin lưu `request.Scope` đọc từ nguồn kiểm tra vào lịch sử chứng chỉ, nhưng `SetScope` lại xây `profile.VerificationScope` từ `certificates[].scope` trong snapshot Seller. Khi phạm vi nguồn đã duyệt khác câu chữ Seller khai, trang public vẫn hiển thị phạm vi khai báo dưới nhãn “Phạm vi đã kiểm tra”.

- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/CertificateVerificationService.cs:118`
- `VYGO_BE/VYGO_BE/Features/Onboarding/Services/OnboardingService.cs:346`
- `VYGO_FE/src/features/suppliers/pages/SupplierDetailPage.tsx:40`

Đề xuất: tạo phạm vi grant từ các bản review đã xác nhận, lưu snapshot kết luận được duyệt và dùng chính kết luận đó cho public DTO. Đây là lỗi chọn nguồn dữ liệu, khác với thay đổi chính sách L1.

### E. Trang gói tài khoản đang mô tả quá khả năng hiện có

Nhóm “Các tính năng đang có” liệt kê “Matching cơ bản”, “Gửi RFQ giới hạn”; nút “Bắt đầu với Member” không kích hoạt Member. Nhóm Free của Buyer còn liệt kê “Đăng sản phẩm”, “Upload bằng chứng”, “Xác minh cơ bản L0–L1”, trong khi các luồng tương ứng hiện dành cho Seller và Buyer chưa có trust verification riêng.

- `VYGO_FE/src/shared/i18n/plansMessages.ts:18`
- `VYGO_FE/src/shared/i18n/plansMessages.ts:75`
- `VYGO_FE/src/shared/i18n/plansMessages.ts:92`
- `VYGO_FE/src/features/plans/pages/PlansPage.tsx:37`

Đề xuất: đồng bộ nội dung hai ngôn ngữ và hành động với chức năng thực tế; ghi rõ phần dự kiến cho đến khi có API/hành vi hoạt động.

### F. Các khác biệt thiết kế khác cần ghi nhận

- **Hồ sơ public và onboarding có dữ liệu riêng:** `CompleteAsync` chỉ khởi tạo thông tin SellerProfile khi chưa tồn tại. Sửa onboarding không tự cập nhật tên/mô tả/category public. Luồng cần hướng dẫn Seller xem lại gian hàng; danh tính pháp lý và tên hiển thị cần có quy tắc rõ.
- **Hộ kinh doanh bị ánh xạ thành Farmer ở profile:** policy onboarding phân biệt `household` với `farmer`, nhưng profile map cả hai thành `SellerType.Farmer`. Điều này có thể gây khó hiểu khi lọc/giải thích điều kiện L1. Cần thống nhất chính sách phân loại trước khi sửa dữ liệu. Căn cứ `OnboardingService.cs:132`.
- **Profile_VN/EU chưa thành engine cấu hình:** logic MST hard-code trong service, nguồn chứng chỉ là các nhánh trong `CertificateVerificationPolicy`, Buyer chỉ có hồ sơ nhu cầu, chưa có VAT/VIES. Đây là khoảng trống so với §3 của proposal.
- **Stack React/API khác Blazor/XAF:** được ghi nhận có chủ đích ở ADR-0001; không xem là lỗi triển khai nghiệp vụ. Không cần đổi stack chỉ để khớp đề xuất tham chiếu.
- **Tài liệu mô tả bị chậm hơn code:** README và `DOC/NEXT-STEPS-2026-11-11.md` còn một số nhận định “chưa có catalog”, trong khi đã có Product, migration, API/UI và test catalog. Khi đánh giá hiện trạng cần ưu tiên bằng chứng từ code/test.

## 5. Những phần đã làm đúng

- Server quyết định cấp, không tin `requestedLevel` từ client; tự suy ra L0/L1/L2 từ bộ giấy tờ.
- L1 có quyết định actor System; L2 bắt buộc Admin, checklist và nguồn kiểm tra; không cho tự duyệt hồ sơ của mình.
- L2 kiểm tra từng chứng chỉ, bằng chứng nguồn, hash, trạng thái và hiệu lực; có yêu cầu bổ sung, thu hồi, tính lại cấp khi hết hạn.
- Hồ sơ nộp có snapshot tách khỏi autosave; có kiểm soát version và chống một số trường hợp nộp trùng/tải lại bằng chứng bị thu hồi.
- Tệp private được kiểm tra ownership; public DTO không trả scan. Catalog tạo media riêng thay vì công khai endpoint tài liệu.
- OCR chỉ hiển thị `Matched/100%` khi đủ ba trường MST/tên/địa chỉ khớp registry; lỗi nguồn không trở thành kết quả khớp.
- Supplier Trust Profile có disclaimer, phạm vi, thời điểm và thời hạn; ý nghĩa L1 tự động được giải thích trên trang chi tiết.

## 6. Kiểm chứng đã chạy

- `npm run build`: đạt TypeScript và production build. Có cảnh báo bundle lớn hơn 500 kB.
- `npm run lint`: exit 0, còn warning React/hooks và regex; không coi đây là xác nhận mọi luồng nghiệp vụ đã đúng.
- Backend: **57/57 test đạt, 0 bỏ qua**, bộ lọc `OnboardingTests`, `BusinessDocumentTests`, `CertificateOcrTests`, `CatalogTests`.
- Lần build backend dùng output mặc định bị khóa DLL bởi Visual Studio/API đang chạy; đã chạy lại thành công vào output riêng `.local/proposal-review-tests`, dùng database test tạm do fixture tạo. Không dừng API/Visual Studio của người dùng.
- Các test có stub cho OCR/registry. Kết quả trên không xác nhận nguồn registry/VIES trực tuyến, dịch vụ OCR thực tế trên mọi mẫu, toàn bộ hành trình browser, hay triển khai production.
- Lần rà soát không sửa mã nghiệp vụ, không đổi chính sách L1 và không triển khai hạ tầng.

## 7. Thứ tự xử lý đề xuất

1. Sửa nguồn phạm vi L2 công khai và nội dung trang gói tài khoản; làm rõ phạm vi kết luận OCR và khác biệt chủ thể.
2. Ghi rõ baseline nghiệm thu: VYGO theo ADR hiện hành hay VYBE gốc, đặc biệt định nghĩa L1.
3. Hoàn tất matching có lý do, RFQ/yêu cầu kết nối có trạng thái và Member mô phỏng có quyền/hạn mức thực tế để khép P0.
4. Bổ sung bảo vệ audit ở DB, provenance Entity–Tag–Evidence, Profile_VN/EU và adapter còn thiếu theo baseline đã chọn.
5. Sau khi P0 hoạt động end-to-end, mở rộng Risk Score/ưu tiên queue, Provider/referral và L3 theo điều kiện của proposal.
