# ADR-0010 — L3 theo phạm vi giao dịch trên VYGO

Ngày: 25/11/2026. Thay thế các giới hạn VN–EU, một grant duy nhất và bộ chứng từ duy nhất trong ADR-0008. Giữ phần bảo mật và lifecycle của ADR-0008.

> Cập nhật 26/11/2026: [ADR-0011](ADR-0011-l3-expiry-and-matching.md) thay quy tắc matching mặc định bằng ưu tiên độ phù hợp và lựa chọn lọc chặt, giới hạn cấp mới tối đa 12 tháng, thêm lịch sử công khai và nhắc gia hạn.

Theo trao đổi đã chốt với chủ dự án: **L1 và L2 còn hiệu lực của cùng chủ thể vẫn là điều kiện bắt buộc**. Không áp dụng phương án bỏ điều kiện L2.

## Phạm vi và xét duyệt

- Mỗi application đề nghị một nhóm hàng + quốc gia giao dịch. Reviewer phải xác nhận riêng hai trường này cùng kết luận bằng văn bản; không suy ra từ OCR hoặc mô tả tự khai. Một application không bao phủ tất cả sản phẩm hoặc thị trường của Seller.
- Mở quốc gia ngoài EU. Trong nước dùng quốc gia VN. Xuất khẩu giữ vận đơn + C/O; trong nước dùng hợp đồng/đơn mua hàng + bằng chứng giao nhận. Cả hai cần hai tài liệu khác nội dung đã được quét sạch, xác minh trực tiếp đối tác, reviewer và approver độc lập, MFA, L1/L2 và thời hạn.
- Nguồn External giữ form và upload hiện có. Nguồn VYGO bổ sung chọn đơn đã hoàn tất thuộc chính Seller. Server kiểm tra ownership, SellerProfile, loại đơn, trạng thái, vụ việc mở/hold; snapshot số đơn, đối tác, điểm đến, nhóm mặt hàng và số lần giao có xác nhận nhận hàng khi nộp. Không đưa giá, ghi chú nội bộ hay chứng từ đơn vào public DTO.
- Approve kiểm tra lại đơn, vụ việc và snapshot. Dữ liệu đơn đã đổi cần yêu cầu bổ sung, tạo bản mới và thẩm định lại. Đơn hoàn tất không tự cấp L3. Thông tin quốc gia, nhóm hàng và chủ thể trong bộ chứng từ vẫn do người thẩm định đối chiếu với đơn và đối tác.
- Policy version hiệu lực là `<L3:PolicyVersion hoặc vygo-l3>:scoped-v2`; thay đổi quy tắc không dùng lại policy snapshot v1.

## Cập nhật thao tác thẩm định — 27/11/2026

- Admin đối chiếu dữ liệu hồ sơ đã nộp theo ba tiêu chí: chủ thể/đối tác, chứng từ giao dịch, mặt hàng/nơi giao dịch. Nhóm hàng, quốc gia, số/ngày giao dịch và danh sách chứng từ được lấy sẵn từ snapshot; không yêu cầu nhập lại.
- Mỗi tiêu chí ghi `Matched`, `Mismatch` hoặc `Insufficient`. Không tự đánh dấu đạt từ dữ liệu seller khai hoặc từ trạng thái đơn. Mục có sai lệch/chưa đủ căn cứ không thể hoàn tất thẩm định, kể cả khi gọi API trực tiếp.
- Người liên hệ/email được gợi ý từ hồ sơ và ghi rõ nguồn seller; admin phải kiểm tra theo lần liên hệ thực tế. Nguồn liên hệ độc lập và bằng chứng xác nhận vẫn bắt buộc. Ngày mặc định là ngày hiện tại, có thể sửa.
- `SaveReview` lưu tiến độ trong JSON của hồ sơ đang thẩm định; chỉ reviewer được phân công, có quyền và MFA mới thực hiện được. Khi yêu cầu bổ sung/từ chối, lưu cả kết quả đối chiếu và dùng lại ghi chú làm lý do. Nội dung review và bằng chứng tham chiếu tiếp tục ẩn với seller.
- Nội dung công khai được gợi ý theo giao dịch cụ thể; biên bản nội bộ được tổng hợp từ kết quả admin đã chọn và có thể sửa. Chỉ công khai phạm vi sau phê duyệt. Không suy rộng một giao dịch thành xác nhận toàn bộ năng lực nhà cung cấp. Hồ sơ lịch sử giữ kết luận đã lưu; không cần migration.

## Nhiều phạm vi và matching

- Mỗi grant ghi `l3Category`, `l3Country`, `l3Scope`, `l3ApplicationId` trong snapshot JSON hiện có. Không cần migration hoặc sửa quyết định đã cấp.
- Seller có nhiều phạm vi Approved cùng lúc; giữ giới hạn một application đang xử lý tại một thời điểm. Tạo hồ sơ mới để thêm phạm vi. Gia hạn phải giữ nhóm hàng/quốc gia cũ, upload lại bằng chứng; duyệt chỉ thay grant cùng phạm vi hoặc grant lịch sử mà revision trỏ tới.
- Thu hồi/hết hạn một phạm vi không vô hiệu các phạm vi độc lập. Mất căn cứ L1/L2 cụ thể vẫn vô hiệu tất cả grant phụ thuộc căn cứ đó. TrustLevel là projection tổng hợp; trust report công khai hiển thị tất cả phạm vi L3 còn hiệu lực, projection tóm tắt hồ sơ dùng grant mới nhất còn hiệu lực.
- Matching yêu cầu mức 3 phải có grant còn hiệu lực khớp một nhóm hàng Buyer yêu cầu và quốc gia giao hàng. Đích EU chấp nhận quốc gia thuộc EU; đích quốc gia cụ thể chỉ khớp chính quốc gia đó. Khi không khai điểm đến, dùng quốc gia Buyer. Điểm đến tự do chưa ánh xạ được không được suy đoán là phù hợp.
- Mức 0–2 vẫn tìm theo logic cũ; nếu Seller có L3 nhưng không khớp nhu cầu thì trả cảnh báo phạm vi chưa xác nhận, không lấy mô tả L3 khác làm phạm vi phù hợp. Chỉ grant L2 được tính điểm chứng nhận để tránh nhân điểm từ các snapshot L3 kế thừa chứng nhận.

## Tương thích và vận hành

- Giữ nguyên hồ sơ, file và lịch sử v1. Grant cũ thiếu trường cấu trúc tiếp tục được đọc với phạm vi lịch sử, nhưng không đủ căn cứ vượt bộ lọc matching L3. Cần tạo revision và được thẩm định lại để tham gia matching theo phạm vi.
- Hồ sơ đang chờ theo v1 phải được yêu cầu bổ sung và nộp revision theo v2; không sửa snapshot đã nộp. Nháp cũ cần chọn nhóm hàng.
- Không bật `PolicyApproved`, thay quyền Admin, áp migration hoặc cấp L3 thật trong đợt lập trình. Các ngưỡng thời gian và gate storage/scanner/MFA giữ như cấu hình hiện có. Khởi động lại backend để dùng contract và service mới.
- Chưa có bộ chứng từ thay thế riêng theo từng nước/phương thức vận tải. Xuất khẩu vẫn cần vận đơn và C/O. Không có suy luận tự động từ tên cảng tự do sang quốc gia.

## Kiểm chứng

- `dotnet test VYGO_BE/VYGO.Tests --no-restore --filter "FullyQualifiedName~L3VerificationTests|FullyQualifiedName~L3ScopePolicyTests"`: 20/20 (SQL test DB riêng).
- Hồi quy `FullyQualifiedName~L3|FullyQualifiedName~OnboardingTests|FullyQualifiedName~TradeTests|FullyQualifiedName~SupplierTests`: 125/125.
- Các kiểm thử mới bao phủ nhiều phạm vi, thay thế đúng phạm vi, thu hồi riêng, public report, matching đúng/sai nhóm hàng và quốc gia; đơn trong nước, quyền xem danh sách, snapshot và chặn/cho duyệt khi vụ việc được mở/giải quyết; từ chối phạm vi lịch sử chỉ có văn bản.
- `npm run build`: đạt. `npm run lint`: không lỗi; repository còn cảnh báo ở các luồng khác.
- `node scripts/l3-browser-smoke.mjs`: đạt, API giả lập; form trong nước/đơn VYGO, Seller nộp, reviewer/approver, retry, ẩn bằng chứng nội bộ, VI/EN tại 320/390/1440px. Đây không phải browser E2E nối API thật hoặc nghiệm thu hạ tầng cấp L3 thật.
