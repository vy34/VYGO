# Theo dõi đơn trên sàn và hoa hồng Seller — 13/11/2026

Căn cứ ưu tiên: [mô hình VYGO đã chốt](../design/VYGO-MARKETPLACE-PRINCIPLES.md). Buyer trả Seller trực tiếp; Seller trả phí VYGO riêng; căn cứ phí là tổng thực thu sau hoàn tiền.

## Đã triển khai

- Admin có `/admin/orders` và `/admin/orders/:id`, vào từ màn quản trị: lọc/tìm/phân trang đơn đã chốt, xem tiến độ, hai bên, tiền đối soát, vụ việc và chứng từ giao dịch.
- Admin không có quyền nhận vai Buyer/Seller hoặc xem giá nháp/ghi chú nội bộ qua API giám sát mới. Controller và service đều kiểm tra quyền Admin.
- Admin đề xuất tỷ lệ/điều khoản phí theo Seller; Seller chấp nhận. Lưu tỷ lệ theo từng đơn lúc trình đơn; chính sách thay đổi không sửa tỷ lệ đơn cũ.
- Đơn chưa có chính sách hiển thị riêng, không mặc định miễn phí. Seller có thể xác nhận áp dụng chính sách đã chấp nhận vào đơn cũ, có cảnh báo tính cả khoản đã thu.
- Căn cứ tính gồm cọc thực thu chưa phân bổ và khoản thanh toán theo phân bổ từng đơn, trừ hoàn tiền đã xác nhận. Cọc phân bổ sau không bị tính lần hai. Phiếu nháp chưa làm tăng/giảm phí.
- Phát sinh/điều chỉnh hoa hồng lưu chênh lệch riêng. Admin ghi nhận khoản Seller thực trả VYGO bằng số tiền, nguồn và tham chiếu; chống trùng/retry/vượt dư phí. Phiếu này không thay đổi tiền Buyer đã trả Seller.
- Seller chủ tài khoản xem chính sách, tỷ lệ đơn, căn cứ, phí phát sinh/đã trả/còn phải trả/trả dư và lịch sử trên panel hoa hồng ở đơn hàng.
- Hoàn tiền sau khi VYGO đã thu phí có thể tạo số phí Seller trả dư; giữ lịch sử, chưa tự hoàn hoặc cấn trừ giữa đơn.

## Kiểm chứng

| Kiểm tra | Kết quả |
| --- | --- |
| Backend toàn bộ | 231 đạt, 0 lỗi, 0 bỏ qua; `VYGO_BE/VYGO.Tests/TestResults/marketplace-full.trx` |
| Ca nghiệp vụ mới | Admin theo dõi và cách ly quyền; cọc không tính trùng; phân bổ nhiều đơn; hoàn giảm phí; thu phí riêng/retry; tỷ lệ khóa; thiếu/chưa chấp nhận chính sách |
| Swagger | Các test generator và HTTP Swagger vẫn đạt trong toàn bộ suite |
| Frontend TypeScript/build | Đạt; còn cảnh báo bundle lớn |
| Lint | Exit 0; còn warnings React/hooks |
| Chrome `scripts/marketplace-browser-smoke.mjs` | Đạt: Admin danh sách/chi tiết, đề xuất chính sách, Seller chấp nhận/áp dụng, Admin ghi nhận phí riêng; rộng 1440/375/320px, không exception JS |
| Schema | Không có model changes chưa có migration |

Browser dùng API giả lập để kiểm tra FE; quy tắc tiền và quyền chạy qua service + SQL test riêng. Đã phát hiện/sửa tràn form chính sách trên mobile rồi chạy lại Chrome đạt. Ảnh `.local/marketplace-admin-1440.png`, `marketplace-admin-375.png`, `marketplace-admin-320.png`.

Đã áp dụng migration local `20261113101255_MarketplaceSellerCommission`. Không seed tỷ lệ/chính sách/thu phí vào dữ liệu doanh nghiệp thật. Khởi động lại API đang debug và refresh FE để dùng bản mới.

## Chưa bao gồm

Statement theo kỳ, thu phí gộp nhiều đơn, xuất báo cáo toàn sàn, trả/cấn trừ phí dư, hóa đơn phí sàn và đối soát ngân hàng tự động chưa triển khai. Xác nhận thực thu hiện dựa bằng chứng các bên, không được coi là ngân hàng đã xác thực. Quy trình sàn còn cần kiểm soát giao dịch ngoài sàn/gian lận/khai thiếu doanh thu.

Việc giản lược các màn chứng từ ERP trước đây chưa hoàn tất; các nhánh đang yêu cầu hóa đơn tham chiếu chưa tự đổi thành luồng không hóa đơn trong đợt này. Không dùng bản này để tuyên bố đã sửa toàn bộ sự lệch hướng sản phẩm. Định hướng ưu tiên đã được ghi tại tài liệu mô hình sàn, README và đặc tả nghiệp vụ.
