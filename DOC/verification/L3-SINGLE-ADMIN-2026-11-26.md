# L3 một Admin — 26/11/2026

Quyết định: [ADR-0012](../decisions/ADR-0012-l3-single-admin.md).

- Cùng một Admin có đủ hai quyền được nhận/thẩm định rồi phê duyệt hồ sơ trong hai bước riêng. Chỉ được phê duyệt sau trạng thái `ReadyForApproval` có kết quả review.
- Giữ kiểm tra quyền từ DB, MFA, cấm xử lý hồ sơ của chính mình, hash/snapshot, căn cứ L1/L2, thời hạn, scanner và kho production khi cấp thật.
- Bỏ điều kiện khác người ở action list, Approve, RequestChanges/Reject sau review và projection công khai. Phương thức mới `AdminTradeReview` mô tả đúng cùng một Admin; kết quả lịch sử hai người tiếp tục dùng `TwoPersonReview`.
- UI chuyển thành **Chờ phê duyệt**; cập nhật mô tả bảo mật và hướng dẫn PDF VI/EN.
- Provisioner hỗ trợ `Permission=both`, thêm/thu hồi hai quyền không tạo claim trùng. `SingleAdmin=true` chỉ chọn tài khoản khi có đúng một Admin; nếu có nhiều tài khoản thì dừng, yêu cầu chọn email cụ thể. Không nâng vai trò Seller/Buyer.

## Kiểm chứng

- Bộ hồi quy `L3|TradeTests|SupplierTests|OnboardingTests`: **130/130 đạt**, không skip, SQL test DB riêng.
- Test mới kiểm tra cùng người thẩm định/phê duyệt, cấp quyền both không trùng, chặn thiếu MFA, chặn bỏ qua review, chặn thiếu quyền approve, public report/count/history cho grant một người và từ chối provisioning khi có nhiều Admin hoặc tài khoản chỉ là Seller.
- Test production storage tiếp tục chặn cấp thật kể cả Admin có cả hai quyền và tự thẩm định hồ sơ.
- `npm run build`: đạt; lint các file API/MFA/public report thay đổi: exit 0.
- `node scripts/l3-browser-smoke.mjs`: đạt luồng một Admin review → approve, giữ request key khi retry, ẩn proof nội bộ, matching và VI/EN 320/390/1440px. Browser dùng API giả lập; không phải E2E production.
- `node scripts/generate-l3-guide.mjs`: đã tạo lại hai PDF.

## Cấu hình local đã áp dụng

Đã chạy thành công lệnh cấp `both` với `SingleAdmin=true` trong môi trường Development. Lệnh xác nhận DB local có đúng một Admin trước khi gán hai quyền, exit 0; không tạo tài khoản hoặc khởi động server.

Người dùng cần khởi động lại backend đang debug, tải lại trang Admin L3 và thiết lập/xác thực Authenticator. Quyền được đọc trực tiếp từ DB, không cần chờ token hết hạn.

Không bật `PolicyApproved`, không triển khai ClamAV/Azure, không cấp L3 thật và không thay phiên debug của người dùng trong lượt này. Những điều kiện tiếp nhận/quét tệp được chẩn đoán trước đó vẫn cần cấu hình riêng.
