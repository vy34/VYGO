# Đặc tả bán hàng VYGO theo quy trình FAST

**Bản triển khai hiện hành sau khi duyệt các đầu việc rà soát:** [Buyer đặt hàng, tiền theo đơn, hoa hồng/đối soát và ngừng mẫu mới](../verification/MARKETPLACE-ORDER-EXPERIENCE-2026-11-13.md). Dùng hướng dẫn này để chạy thử; các mô tả FAST/ERP cũ bên dưới không là đường đi bắt buộc của giao dịch trên sàn.

**Định hướng sản phẩm ưu tiên:** [VYGO là sàn B2B, thu hoa hồng Seller](VYGO-MARKETPLACE-PRINCIPLES.md). FAST là tham khảo nghiệp vụ. Đã chốt phí trên tổng thực thu sau hoàn, Buyer trả Seller trực tiếp và Seller trả phí sàn riêng; không phát triển VYGO thành phần mềm kế toán.

Đợt điều chỉnh theo mô hình sàn: [Admin giám sát đơn và hoa hồng — phạm vi, kiểm chứng, giới hạn](../verification/MARKETPLACE-COMMISSION-2026-11-13.md).

**Rà soát toàn luồng theo yêu cầu mới:** [hiện trạng, điểm lệch mục tiêu, phần nên giữ/bỏ và thứ tự điều chỉnh](VYGO-MARKETPLACE-FLOW-AUDIT-2026-11-13.md). Các đề xuất này thay định hướng triển khai tiếp theo; không coi đã sửa code hoặc đã gỡ module mẫu.

Ngày lập: 13/11/2026. Phiên bản: 0.1 — tài liệu để rà soát trước khi code.

Yêu cầu của chủ dự án: lấy quy trình bán hàng, duyệt báo giá và các nghiệp vụ liên quan của FAST làm chuẩn tham chiếu; giao diện nghiệp vụ FE theo bố cục FAST đã cung cấp.

## Đọc theo thứ tự

| Tài liệu | Nội dung |
| --- | --- |
| [01 — Căn cứ FAST](FAST-SALES-01-REFERENCE.md) | Những gì đã đối chiếu với tài liệu chính thức, nguồn và các điểm chưa thống nhất |
| [02 — Luồng và quy tắc VYGO](FAST-SALES-02-BUSINESS.md) | Chứng từ, trạng thái, quyền, số lượng, tiền, kế thừa, tương thích dữ liệu cũ và kế hoạch triển khai |
| [03 — Đặc tả FE](FAST-SALES-03-FRONTEND.md) | Menu, danh sách, form báo giá, duyệt, chọn chứng từ nguồn, giao nhận, hóa đơn và thanh toán |
| [04 — Kiểm soát và nghiệm thu](FAST-SALES-04-ACCEPTANCE.md) | Tình huống chuẩn, lỗi, đồng thời, phân quyền và điều kiện mở từng giai đoạn |
| [05 — Luồng đã triển khai và cách vận hành](FAST-SALES-05-IMPLEMENTED-FLOW.md) | Luồng FE/BE hiện hành, cọc/phân bổ/hàng trả/hoàn tiền/vụ việc và điều kiện hoàn tất |

## Cách hiểu tài liệu

- **FAST xác nhận:** mô tả ngắn có nguồn tại tài liệu 01. Đây là hành vi phần mềm trong nguồn đã đọc, không phải kết luận pháp lý cho mọi giao dịch.
- **VYGO quy định:** đặc tả được viết cho hệ thống nhiều doanh nghiệp Buyer/Seller; không khẳng định FAST cài đặt giống như vậy.
- **Cần xác minh:** nguồn chưa đủ hoặc diễn đạt chưa thống nhất; có phương án mặc định để chuẩn bị thiết kế, chưa được gọi là tương thích đầy đủ FAST.

Quy trình gốc được giữ làm chuẩn, bao gồm báo giá, phê duyệt, hợp đồng khung, đơn hàng, giao hàng, xuất kho, hóa đơn, thu tiền, treo và đóng chứng từ. Chia giai đoạn là thứ tự thực hiện, không loại bỏ các nghiệp vụ khỏi phạm vi tổng thể.

Tài liệu FE áp dụng phong cách FAST cho phân hệ giao dịch theo yêu cầu mới của chủ dự án. Không yêu cầu thay giao diện onboarding hoặc trang giới thiệu. Chưa sửa FE/BE, schema, dữ liệu hay chạy migration trong đợt viết tài liệu này.

Đợt triển khai sau khi chủ dự án yêu cầu code: xem [phạm vi thực tế, kiểm chứng và phần còn lại](../verification/SALES-WORKFLOW-2026-11-13.md). Các tài liệu 01–04 bên trên vẫn là đặc tả mục tiêu, không phải danh sách chức năng đã hoàn tất.

**Cập nhật RFQ sau yêu cầu thay toàn bộ màn cũ:** [luồng chứng từ RFQ mới và kiểm chứng](../verification/RFQ-FAST-REPLACEMENT-2026-11-13.md). Bản này thay phần RFQ giữ giao diện/thao tác cũ của đợt triển khai đầu; các giới hạn tích hợp kho/kế toán của đợt đầu vẫn áp dụng.

**Đợt hoàn thiện đến hoàn tất giao dịch:** [chức năng thực tế, kiểm chứng, migration và phần còn lại](../verification/SALES-COMPLETION-2026-11-13.md). Đọc bản này để biết tình trạng mới nhất; những mục đã bổ sung thay thế giới hạn tương ứng của biên bản đầu.

## Ba điều cần đọc trước khi triển khai

1. Một báo giá theo nhánh trực tiếp chỉ làm nguồn cho một đơn hàng; nhiều đơn theo đợt đi qua hợp đồng khung. Đây là điều chỉnh so với tư vấn ban đầu trong hội thoại, căn cứ nguồn F02.
2. Phê duyệt nội bộ, phát hành cho đối tác và xác nhận thương mại là ba trục riêng. Duyệt nội bộ không tự xác nhận thay Buyer.
3. Kho, hóa đơn và công nợ cần xác định hệ thống chịu trách nhiệm. Giai đoạn chỉ liên kết FAST/MISA thì VYGO không tự ghi thêm tồn kho hoặc bút toán kế toán.

Các quyết định chưa xác nhận được liệt kê ở cuối tài liệu 02; các phần còn lại đủ dùng để rà soát thiết kế và chia công việc trước khi code.
