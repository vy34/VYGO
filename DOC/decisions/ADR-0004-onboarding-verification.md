# ADR-0004 — Onboarding Buyer/Seller và thẩm định L1/L2

Ngày: 10/11/2026. Trạng thái: đã triển khai P0 bên dưới.

> Cập nhật 11/11/2026: chủ dự án yêu cầu L1 cũng phải được Admin đối chiếu và phê duyệt. [ADR-0006](ADR-0006-admin-review-l1.md) thay thế quy tắc tự cấp L1 trước đây; giao diện giữ nguyên bố cục.

Cập nhật 11/11/2026: [ADR-0005](ADR-0005-trade-mvp.md) bổ sung scope L2 từ review nguồn, so chủ thể khai báo với OCR, Temporal Tables/trigger quyết định bất biến và các luồng matching/RFQ/Member. Catalog đã có chức năng nhập từ sản phẩm onboarding; các mô tả lịch sử “chưa có catalog” bên dưới được thay thế bởi triển khai này.

## Quy tắc nghiệp vụ

Theo điều chỉnh mới của chủ dự án: **L1 cần Admin đối chiếu và phê duyệt**. Backend chỉ tạo hồ sơ chờ duyệt sau khi nhận đủ giấy tờ cơ bản theo loại hình và kiểm tra kỹ thuật tệp. OCR/tra cứu tự động hỗ trợ đối chiếu, không tự cấp trust. AI không có quyền xét duyệt.

- Seller có thể hoàn tất ở L0 và bổ sung giấy tờ sau. Doanh nghiệp/HTX/hộ kinh doanh gửi đủ hồ sơ cơ bản để Admin đối chiếu và duyệt L1. Nông dân không bị bắt buộc MST để hoàn tất L0; bộ giấy tờ L1 riêng còn chờ chính sách D-11, giao diện không tự áp dụng ĐKKD doanh nghiệp cho nông dân.
- L2 cần giấy tờ cơ bản và chứng nhận có tên, số, đơn vị cấp, phạm vi, ngày hết hạn, tệp. Admin phải duyệt L1 của đúng chủ thể và bộ giấy tờ trước khi duyệt L2. Không tính cấp bằng số lượng chứng nhận.
- Seller không chọn cấp hồ sơ. Giao diện hiển thị cấp dự kiến theo bằng chứng; backend tự xác định luồng khi gửi: không có giấy tờ → L0, có giấy tờ cơ bản → hồ sơ L1 chờ Admin, có thêm chứng nhận hợp lệ → tạo cả hồ sơ L1 và L2 chờ Admin; không tự nâng cấp khi gửi. `requestedLevel` trong payload cũ không quyết định cấp; backend chuẩn hóa trường này trong snapshot. Nông dân vẫn áp dụng chính sách L0 cho đến khi có bộ giấy tờ riêng.
- Buyer khai thông tin liên hệ, nhu cầu mua và tiêu chí nhà cung cấp. Buyer có thể chọn không yêu cầu cấp tối thiểu, hoặc L1/L2/L3 của Seller; lựa chọn này không cấp trust cho Buyer.
- Chưa mở luồng cấp L3 thật: chưa có bộ tiêu chí và tham chiếu vận hành đã chốt. L3 trong tiêu chí Buyer chỉ là mong muốn tìm nguồn hàng.
- Hoàn tất onboarding không tự công khai gian hàng. Seller chủ động kiểm tra và bật công khai ở `/seller/profile`.

## Lưu trữ và tính nhất quán

`OnboardingRecord` lưu JSON bản nháp theo OwnerId + Role, trạng thái hoàn tất, thời điểm và SQL ROWVERSION. Tài khoản lấy từ JWT. Server quyết định Completed và TrustLevel, không tin cờ tự khai từ client.

Frontend tự lưu nháp sau 800 ms, thông báo đang lưu/đã lưu/lỗi/xung đột. localStorage giữ phần chưa đồng bộ để khôi phục sau lỗi mạng hoặc tải lại. Các lần lưu/gửi trong cùng vai trò được xếp tuần tự; stale version trả 409, người dùng chủ động chọn dùng bản trên hệ thống. Thay tài khoản ngăn tác vụ đang chờ ghi nhầm sang tài khoản mới. Đăng xuất đợi lưu nháp; không cho hoàn tất trong khi tệp đang tải.

Khi đăng nhập hoặc mở ở thiết bị khác, frontend đọc trạng thái từ server trước khi quyết định chuyển vào onboarding. Cờ completed cũ chỉ có ở trình duyệt không thay thế được kết quả lưu server. Bản nháp cũ được giữ khi server chưa có bản ghi; tệp cũ chỉ ở thiết bị cần chọn lại để gửi lên hệ thống.

SellerProfile nháp được tạo khi hoàn tất lần đầu và gắn với owner hiện tại. Nếu đã có SellerProfile thì tái sử dụng cùng hồ sơ; thông tin biên tập công khai tiếp tục do Seller quản lý tại `/seller/profile`. Sản phẩm hiện lưu trong hồ sơ onboarding, chưa trở thành catalog/SKU công khai.

## Tài liệu private

`PrivateAttachment` giữ tên, owner, MIME, kích thước, SHA-256 và ngày nhận. Bản gốc lưu ở thư mục private ngoài wwwroot; tên vật lý là GUID, không dùng tên do người dùng nhập để tạo đường dẫn. Có thể cấu hình đường dẫn bền vững bằng `Documents:StoragePath` / `Documents__StoragePath`. Mặc định là `private-documents` trong thư mục làm việc của API, được bỏ qua trong Git.

API chỉ phục vụ tệp cho Seller owner hoặc Admin; Buyer/Guest không được đọc scan. Response no-store/nosniff; modal dùng Blob URL từ request đã xác thực rồi thu hồi URL khi đóng. Public API không trả ObjectKey, scan hoặc metadata cá nhân của bằng chứng.

Tài liệu PDF/PNG/JPG tối đa 15 MB; ảnh sản phẩm PNG/JPG/WebP tối đa 5 MB. Server kiểm tra kích thước, dấu hiệu định dạng nội dung, quyền sở hữu và tệp tồn tại. Giấy tờ pháp lý được đọc OCR cục bộ và đối chiếu MST, tên, địa chỉ với nguồn tra cứu công khai Cổng Quốc gia ngay sau upload; xem [luồng OCR và đối chiếu](UPLOAD-OCR-business-check.md). Kết quả chỉ mô tả các trường đã đối chiếu, chưa xác thực tính thật của giấy tờ và chưa có antivirus. Giới hạn hiện tại 300 tệp/tài khoản; bản đã nộp giữ lại để tra soát, chưa có job dọn tệp nháp/retention.

## Hồ sơ thẩm định và audit

`VerificationCase` chứa snapshot JSON không bị sửa bởi autosave, cấp đề nghị, policy version, trạng thái, thời điểm và ROWVERSION. `VerificationDecision` ghi actor System/Admin, hành động, lý do, nguồn kiểm tra, cấp trước/sau và thời điểm. API không có thao tác sửa/xóa quyết định.

- L1: `Submitted` → Admin `Approve` / `RequestChanges` / `Reject`. Chỉ cấp L1 sau khi Admin xác nhận checklist và ghi nguồn đối chiếu; chính sách mới `2026-11-11-admin-l1`.
- L2: `Submitted` → Admin `Approve` / `RequestChanges` / `Reject`. Duyệt bắt buộc checklist về bản gốc/nguồn cấp, chủ thể, hiệu lực/phạm vi và ghi nguồn kiểm tra.
- Bổ sung: tạo case/snapshot mới; case cũ đang chờ hoặc yêu cầu bổ sung chuyển `Superseded`, giữ lịch sử cũ. Gửi lại cùng snapshot đang chờ/đã duyệt không tạo case trùng.
- Thu hồi: thêm quyết định, cập nhật cấp theo căn cứ còn hiệu lực. Thu hồi L1 vô hiệu hóa các case phụ thuộc. Tệp đã bị thu hồi không thể được tải lại cùng nội dung để vượt qua thu hồi.
- Thay chủ thể/MST khi gửi lại: yêu cầu tệp mới, thu hồi căn cứ trước rồi xét theo bộ hồ sơ mới.
- Admin không tự duyệt case của mình. Kiểm tra version khi quyết định; quyết định, trạng thái case và cấp hiện tại cùng giao dịch SQL.
- Chứng nhận hết hạn: khi đọc danh bạ, hồ sơ hoặc hàng đợi, backend ghi sự kiện Expire và tính lại cấp trước khi trả dữ liệu. Chưa có job gửi cảnh báo định kỳ. Hiệu lực chứng nhận nhập theo ngày được tính đến cuối ngày UTC; giao diện hiển thị ngày hết hạn theo UTC để không lệch ngày theo múi giờ thiết bị.

Public Trust Profile hiển thị L1 đã duyệt hoặc phạm vi/thời hạn L2 thực tế, kèm disclaimer. Quyết định tự cấp lịch sử được giữ nguyên theo ADR-0006. Nguồn kiểm tra nội bộ chỉ trả cho Admin. Hàng đợi hiện trả tối đa 200 case mới nhất; chưa có phân trang quy mô lớn.

## API thực tế

| Method | Endpoint | Quyền / mục đích |
| --- | --- | --- |
| GET | `/api/v1/onboarding` | Tài khoản đã đăng nhập; các hồ sơ của chính mình |
| PUT | `/api/v1/onboarding/{Buyer|Seller}` | Đúng vai trò; lưu nháp kèm ExpectedVersion |
| POST | `/api/v1/onboarding/{Buyer|Seller}/complete` | Đúng vai trò; kiểm tra lại, xác nhận, hoàn tất và cấp/gửi xét |
| POST | `/api/v1/onboarding/files` | Seller upload multipart field `file` |
| GET | `/api/v1/onboarding/files/{id}` | Seller owner hoặc Admin đọc bản gốc |
| GET | `/api/v1/onboarding/verification` | Seller xem case và phản hồi |
| GET | `/api/v1/onboarding/admin/verification` | Admin xem hàng đợi và lịch sử |
| POST | `/api/v1/onboarding/admin/verification/{id}/decisions` | Admin quyết định kèm ExpectedVersion |

Migration: `AddOnboardingAndVerification`, `AddVerificationScope`. Đã áp dụng cho database phát triển VYGO trên SQL Server local; integration tests dùng database tạm riêng và tự dọn dữ liệu/tệp test.

## Giao diện và kiểm tra

Buyer/Seller dùng chung header, hướng dẫn theo bước, thông báo đồng bộ, modal tài liệu và quy chuẩn form tại `src/features/onboarding/styles/onboarding-ui.css`. Màu/font tiếp tục lấy từ `theme.css`. Các mục có dấu * là bắt buộc; quy mô doanh nghiệp Buyer và các thông tin bổ sung có thể để trống. Chứng nhận và mã PUC/PHC không dùng làm điều kiện chặn hoàn tất L0/L1 nếu không khai báo.

Kiểm tra API trong `VYGO.Tests/OnboardingTests.cs`: quyền theo vai trò/owner, lưu và hoàn tất Buyer, L0 không giấy tờ, Farmer không MST, L1 chờ Admin/idempotent, stale version, tệp giả định dạng, L2 checklist/nguồn kiểm tra/snapshot riêng, bổ sung, hết hạn/phạm vi public, thu hồi và chặn tải lại bằng chứng bị thu hồi.

Kiểm tra trình duyệt: `node scripts/onboarding-browser-smoke.mjs` với Vite đang chạy. Bài kiểm tra mock API trong Chrome headless, không tạo tài khoản hay bằng chứng demo trong database thật. Kiểm tra 320/375/768/1440px, không tràn ngang, lưu/khôi phục/bổ sung/sửa, lỗi mạng/tải lại/thử lại, preview bản gốc/Escape, queue và quyết định Admin. Ảnh nằm trong `.local/onboarding-v2-*`. Có thể đặt `CHROME_PATH` và `VYGO_UI_ORIGIN` nếu môi trường khác.
