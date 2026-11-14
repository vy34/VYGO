# ADR-0005 — Matching, RFQ và Member mô phỏng

Ngày: 11/11/2026. Phạm vi được chủ dự án yêu cầu: sửa các lỗi trong bản rà soát VYBE và triển khai cả matching, RFQ, Member. React/API C#/SQL Server và chính sách L1 tự động của ADR-0004 được giữ nguyên.

## Luồng sử dụng

- Buyer hoàn tất onboarding → `/buyer/matching` → xem lý do và thông tin chưa xác nhận → mở Trust Profile hoặc gửi RFQ.
- Trang supplier và product có liên kết gửi RFQ; khách chưa đăng nhập đi qua bước xác thực/onboarding rồi trở lại form.
- `/buyer/rfqs/new?seller=...&product=...` tạo yêu cầu cho một Seller, 1–20 mặt hàng. Có thể gửi yêu cầu kết nối bằng cách ghi nhu cầu sản phẩm và điều kiện trao đổi.
- `/rfqs` và `/rfqs/:id`: hộp thư và lịch sử trao đổi riêng của Buyer/Seller tham gia. Không công khai message, bằng chứng hoặc dữ liệu tài khoản.
- `/plans`: hiển thị quyền lợi thực tế theo vai trò và cho kích hoạt Member DEMO sau khi chủ động đánh dấu đồng ý. Trạng thái/hạn mức lấy từ API, không chỉ đổi nhãn trên trình duyệt.

## Matching

`GET /api/v1/matching` chỉ dành cho Buyer, đọc nhu cầu đã lưu server. Chỉ xét gian hàng công khai, đúng category hoặc có sản phẩm công khai thuộc category, đạt trust tối thiểu, không phải gian hàng của chính Buyer.

Thứ tự: Trust cao hơn trước → ưu tiên Seller Member còn hiệu lực trong cùng cấp → điểm phù hợp bổ sung của Buyer Member → ID ổn định. Hết hạn bằng chứng được xử lý trước khi tìm.

- Free: tối đa 5 gợi ý, lý do category/trust, thông tin chưa xác nhận.
- Buyer Member: tối đa 20 gợi ý, thêm đối chiếu thị trường tự khai, MOQ/năng lực sản phẩm và chứng chỉ có hồ sơ review phù hợp tên yêu cầu.
- Quy đổi kg ↔ tấn khi so số lượng; đơn vị khác chỉ so khi trùng. Thiếu đơn vị/năng lực không được coi là đạt điều kiện số lượng.
- Thị trường giao hàng không ánh xạ được không được tự cho là khớp. Nếu Buyer chưa khai điểm đến, có thể dùng quốc gia Buyer để xác định VN/EU.
- Category, thị trường, MOQ và năng lực vẫn là tự khai. Trust tổng thể không biến mọi sản phẩm/tag thành đã xác minh.
- Chứng chỉ có tên phù hợp chỉ cung cấp tham chiếu phạm vi Admin đã kiểm tra; vẫn cảnh báo phải đánh giá phạm vi đối với sản phẩm/thị trường cụ thể. Chưa có engine suy luận điều kiện xuất khẩu, AI Risk Score hoặc engine Market Verification Profile/VIES.

Policy version: `2026-11-11`. Public API chỉ trả scope kết luận, không trả URL nguồn nội bộ, bản gốc hoặc ghi chú Admin.

## RFQ

| Trạng thái hiện tại | Người thực hiện | Hành động | Trạng thái sau |
| --- | --- | --- | --- |
| Mới | Buyer | Submit | Submitted |
| Submitted / Responded | Seller nhận | Respond | Responded |
| Submitted / Responded | Seller nhận | Decline | Declined |
| Submitted / Responded | Buyer tạo | Cancel | Cancelled |
| Responded | Buyer tạo | Close | Closed |

Mọi hành động cần nội dung/lý do, ownership và version đúng. Bên ngoài hồ sơ nhận 404; không cho Buyer thực hiện thao tác Seller hoặc ngược lại. Gian hàng bị đình chỉ không được phản hồi; gian hàng không công khai không nhận RFQ mới. RFQ cũ vẫn xem được bởi hai bên.

RFQ lưu snapshot tên hai bên, message, mặt hàng và lịch sử. `BuyerId + RequestKey` unique; gửi lại cùng key/nội dung trả RFQ cũ, key cũ với nội dung khác trả 409. ProductId nếu có phải là sản phẩm công khai thuộc đúng Seller.

RFQ không tạo Quotation/TradeOrder/Commission; phản hồi là trao đổi, chưa phải offer được Buyer chấp nhận. Các module giao dịch đó thuộc bước tiếp theo.

## Member và hạn mức

- Mặc định Free 3 RFQ/tháng UTC; Member DEMO 30 RFQ/tháng UTC, 30 ngày kể từ kích hoạt. Đây là cấu hình thử nghiệm MVP, chưa phải bảng giá/chính sách thương mại cuối cùng.
- Cấu hình `Trade:FreeMonthlyRfqLimit` và `Trade:MemberMonthlyRfqLimit`; backend quyết định hạn mức. RFQ đã hủy/từ chối vẫn tính lượt để tránh vòng lặp lạm dụng.
- Không có thanh toán, không yêu cầu thông tin billing. Không tự cấp L2/L3 khi kích hoạt Member.
- Kích hoạt lại trong thời gian hiệu lực trả trạng thái hiện tại, không kéo dài hạn. Hết hạn quay về quyền Free; lịch sử RFQ vẫn giữ nguyên.
- SQL application lock theo owner, gắn với transaction, bao quanh kích hoạt và gửi RFQ để hạn mức/idempotency hoạt động cả khi nhiều API instance. Khi tài khoản bận hoặc tranh chấp, trả 409 và cho thử lại với cùng RequestKey.
- Lưu các sự kiện `RfqLimitReached`, `DemoActivated`, `RfqSubmitted`, `BasicMatchingViewed`, `AdvancedMatchingViewed` để theo dõi chuyển đổi. Chưa có dashboard phân tích conversion.

## Sửa luồng bằng chứng

- Scope L2 public lấy từ bản review đã xác nhận của Admin, không lấy scope tự khai. Migration sửa các scope cũ từ nguồn review còn hiệu lực.
- Business-check trả riêng `Identity`: so MST/tên/địa chỉ trên form với nội dung OCR. Kết quả registry vẫn chỉ so giấy tờ ↔ registry. Cả hai kết quả không xác thực tính thật của bản scan, không tự thay đổi cấp L1.
- Cache business-check v3 chỉ lưu kết quả tài liệu/registry; danh tính trên form luôn được so lại, không lưu lẫn vào cache. Chỉnh form không cần đọc OCR lại khi cache còn hiệu lực.
- `VerificationCases` và `VerificationDecisions` dùng Temporal Tables; trigger chặn UPDATE/DELETE quyết định. Quyết định bổ sung/thu hồi phải là record mới. Tài khoản ứng dụng khi triển khai cần quyền dữ liệu tối thiểu, không có ALTER/DISABLE TRIGGER hoặc tắt system versioning; DBA đặc quyền vẫn cần quy trình quản trị/backup riêng.

## Migration và kiểm tra

Migration: `20261111083105_AddTradeWorkflowAndVerificationHistory`. Ứng dụng không tự migrate khi khởi động. Sau khi cập nhật database, khởi động lại API để nạp code và cấu hình EF mới, đặc biệt cấu hình OUTPUT khi có trigger.

Kiểm tra nghiệp vụ trong `TradeTests`, `BusinessDocumentTests`, `OnboardingTests`; kiểm tra giao diện bằng `node scripts/trade-browser-smoke.mjs` với Vite đang chạy. Script dùng API giả lập và Chrome profile riêng; không seed dữ liệu demo vào database thật.

Các phần chưa mở: Quotation/Order/Commission, Provider/referral, AI Risk Score, cấp L3 thật, VIES/Market Verification Profile và kiến trúc provenance tag riêng. Tài liệu rà soát trước triển khai vẫn là bản chụp hiện trạng cũ, không thay thế ADR này.
