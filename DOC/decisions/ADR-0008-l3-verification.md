# ADR-0008 — L3 của Seller: chứng từ XNK và tham chiếu EU

Ngày: 16/11/2026. Trạng thái: đã triển khai workflow; cấp thật cần cấu hình vận hành.

> Cập nhật 26/11/2026: [ADR-0012](ADR-0012-l3-single-admin.md) cho phép cùng một Admin có đủ hai quyền thẩm định và phê duyệt trong hai bước riêng, thay điều kiện bắt buộc hai người khác nhau bên dưới.

> Cập nhật 25/11/2026: [ADR-0010](ADR-0010-l3-scoped-trade.md) mở phạm vi giao dịch, liên kết đơn VYGO, nhiều grant theo nhóm hàng/quốc gia và matching theo phạm vi. L1 + L2 vẫn bắt buộc. Các mô tả VN–EU và thay toàn bộ grant bên dưới được giữ làm lịch sử thiết kế v1.

Phạm vi theo yêu cầu đã xác nhận: **Seller nộp, Admin thẩm định/phê duyệt; Buyer đọc kết quả công khai**. Không cấp trust cho Buyer trong đợt này.

Nguồn thiết kế: [kế hoạch trước code](../VYGO-L3-KE-HOACH-TRIEN-KHAI.txt), VYBE Proposal mục 3/6 và ADR-0004/0006. L1/L2 vẫn cần Admin duyệt. Những dòng “chưa có L3” trong tài liệu lịch sử được thay thế bởi ADR này và [hướng dẫn vận hành](../verification/L3-VERIFICATION-2026-11-16.md).

## Quyết định

- L3 có application/version riêng; snapshot của Seller không đổi sau khi nộp. Bổ sung/gia hạn tạo application mới liên kết bản trước, upload bằng chứng mới. Hồ sơ đã nộp không bị autosave sửa lại.
- Bản đầu yêu cầu một giao dịch VN–EU, Bill of Lading và C/O khác nội dung, một đối tác tham chiếu EU. Chưa có ngoại lệ chứng từ. Không suy ra điều kiện xuất khẩu hoặc sự thật của chứng từ chỉ từ hash/OCR.
- L3 phụ thuộc **đúng case L1 và L2** còn hiệu lực, cùng chủ thể. Snapshot grant kế thừa hồ sơ pháp lý; phạm vi công khai lấy từ kết luận reviewer, không lấy nguyên phạm vi Seller tự khai.
- Tách quyền Identity claim `permission=l3.review` và `permission=l3.approve` trên tài khoản Admin. Phân công reviewer theo case; approver chỉ đọc hồ sơ đã hoàn tất review. Không tự cấp các quyền này cho mọi Admin.
- Reviewer khác approver và owner. Backend đọc quyền hiện hành từ DB; ẩn nút không thay kiểm tra quyền. Không thể dùng endpoint quyết định L1/L2 cũ để xử lý L3.
- Thao tác đặc quyền có step-up bằng mật khẩu và authenticator/recovery code, gắn session + security stamp trong 10 phút. Đây là kiểm soát nghiệp vụ L3; chưa biến toàn bộ đăng nhập Admin thành đăng nhập MFA bắt buộc.
- Recovery code dùng một lần; có tạo lại mã và thay khóa authenticator sau khi chứng minh mật khẩu + yếu tố cũ/recovery code. Thay khóa thu hồi các phiên khác; khóa mới phải được xác nhận trước khi thẩm định tiếp.
- Mutation có RowVersion, request key/fingerprint, khóa SQL và transaction. Retry không tạo quyết định/grant thứ hai. Gia hạn được duyệt thay thế grant L3 cũ, không để thu hồi bản mới làm sống lại badge cũ.
- File L3 tách khỏi PrivateAttachment của L1/L2, không lọt qua quyền đọc file Admin tổng quát cũ. Owner không đọc proof thẩm định nội bộ. File được kiểm hash khi dùng; pending/infected không được preview, submit hoặc approve.
- Quét ClamAV INSTREAM, không tự đánh dấu sạch khi scanner lỗi. Local storage chỉ phục vụ phát triển, **không được cấp L3 thật**. Adapter production ban đầu là Azure Blob qua SDK chính thức, kiểm tra container private, mã hóa server khi đọc, upload có điều kiện chống ghi đè; SAS chỉ ở server, tắt SDK content/request logging.
- Mặc định `PolicyApproved=false`. Các ngưỡng 24 tháng/90 ngày/12 tháng là cấu hình đề xuất, không phải chính sách thương mại đã được tự động phê duyệt. Snapshot policy được lưu khi submit; đổi policy yêu cầu gửi lại hồ sơ.
- Sau duyệt, tạo VerificationCase/Decision cấp 3 để tái sử dụng projection public và matching. Workflow/permission mới vẫn là nơi duy nhất cấp/thu hồi L3. L3 không xuất hiện trong hàng đợi L1/L2 cũ.
- Thu hồi căn cứ qua API vô hiệu L3 trong cùng transaction; hết hạn, phụ thuộc mất hiệu lực hoặc đình chỉ được kiểm trên đường đọc. Worker hết hạn là bổ sung opt-in, không phải điều kiện duy nhất bảo vệ public badge.
- L3Events append-only có temporal history và trigger chặn sửa/xóa. Runtime DB account vẫn phải được tách khỏi tài khoản migration/DB owner khi vận hành.

## Giới hạn đã ghi nhận

Chưa tự triển khai tài nguyên Azure/ClamAV, chưa liên hệ đối tác, chưa cấp L3 thật. Chưa kiểm chứng backup/restore production hoặc browser E2E nối API thật. Nhắc trước hạn/retention tự động và màn demo riêng chưa triển khai; kiểm thử chỉ dùng dữ liệu mô phỏng trong DB test riêng. Không báo các phần này là đã hoàn tất.

Scanner không thay công cụ kiểm định chứng từ. Chưa có bộ phân tích PDF mã hóa/tính hợp lệ cấu trúc chuyên biệt trong upload L3; reviewer phải yêu cầu bổ sung khi không đọc/đối chiếu được. Không gửi giấy tờ cho OCR/LLM bên ngoài trong luồng này.
