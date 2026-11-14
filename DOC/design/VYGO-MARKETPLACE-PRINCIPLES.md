# VYGO là sàn B2B, thu hoa hồng từ Seller

Đầu việc rà soát đã được chủ dự án duyệt và triển khai: [luồng đơn hàng hiện hành, cách chạy thử và kiểm chứng](../verification/MARKETPLACE-ORDER-EXPERIENCE-2026-11-13.md). [Báo cáo rà soát](VYGO-MARKETPLACE-FLOW-AUDIT-2026-11-13.md) được giữ làm căn cứ lịch sử.

Chốt theo chủ dự án ngày 13/11/2026. Tài liệu này có ưu tiên về định hướng sản phẩm so với các phần thiết kế trước đây nghiêng về ERP/kế toán.

## Mô hình đã chốt

VYGO kết nối Buyer–Seller, hỗ trợ RFQ/báo giá/chốt đơn, theo dõi giao nhận, xử lý vụ việc, đối soát giao dịch và thu phí sàn. FAST là nguồn tham khảo tính chặt chẽ của nghiệp vụ, không phải danh mục chức năng phải bê toàn bộ vào VYGO.

- Buyer trả tiền hàng **trực tiếp Seller**.
- Hoa hồng tính trên **tổng tiền Seller thực thu sau hoàn tiền**.
- Seller trả hoa hồng **riêng cho VYGO**; VYGO không giữ tiền hàng hay giả định có ví để tự khấu trừ.
- Admin giám sát đơn, giao nhận, tiền đối soát, vụ việc và hoa hồng. Admin không duyệt giá hoặc chấp nhận/xác nhận tiền hàng thay Buyer/Seller.

Tổng tiền giao dịch trên sàn, hoa hồng phát sinh và phí sàn đã thu là ba chỉ tiêu riêng. Không gọi tổng tiền Buyer trả Seller là doanh thu phí VYGO.

## Chính sách và cách tính đã triển khai

`Hoa hồng lũy kế = Round(Thực thu sau hoàn × Tỷ lệ của đơn / 100)`.

Admin đề xuất chính sách theo Seller gồm tỷ lệ và điều khoản. Seller chấp nhận chính sách. Khi Buyer gửi đặt hàng hoặc Seller trình đơn mới, hệ thống yêu cầu và lưu tỷ lệ từ chính sách hợp lệ đã chấp nhận. Đơn đã có tỷ lệ không bị đổi bởi chính sách sau này. Không nhập tỷ lệ không được tự trở thành miễn phí; 0% phải được ghi rõ.

Đơn cũ hoặc thiếu chính sách hiển thị **chưa áp dụng**, không tự mặc định miễn phí 0% hay áp phí hồi tố. Seller có thể chủ động xác nhận áp dụng chính sách đã chấp nhận cho đơn, kèm cảnh báo rằng tiền đã thu của đơn cũng được tính.

Tiền thực thu gồm cọc đã xác nhận, kể cả trước hóa đơn; phân bổ cọc không tính thu lần hai. Khoản thu nhiều hóa đơn/nhiều đơn chia theo allocation của từng đơn. Phiếu thu/hoàn nháp chưa ảnh hưởng căn cứ. Hoàn tiền giảm căn cứ sau xác nhận của bên nhận. Hàng trả chưa hoàn tiền không tự giảm thực thu.

Theo lựa chọn **tổng thực thu**, công thức hiện không loại riêng thuế/phí vận chuyển đã nằm trong khoản tiền Buyer trả. Đây là chính sách phần mềm đã chọn, không phải quy định thuế hay hướng dẫn ghi nhận kế toán.

VND làm tròn 0 số lẻ; USD/EUR 2 số lẻ. Mỗi lần thay đổi ghi chênh lệch so với hoa hồng lũy kế trước, giữ nguyên lịch sử. Không cộng khác nguyên tệ.

Khoản Seller trả phí sàn có chứng từ nhận riêng, số tham chiếu/nguồn xác nhận và chống retry/trùng. Không tăng tiền hàng Buyer đã trả. Nếu hoàn tiền khiến phí phải trả thấp hơn phí đã thu, hiển thị **phí Seller trả dư**, không xóa phiếu thu phí cũ.

## Màn hình

- Admin → **Đơn hàng trên sàn** → `/admin/orders`, chi tiết `/admin/orders/:id`: đối tác, tiến độ, thực thu, vụ việc, chứng từ đối soát và panel hoa hồng.
- Admin → `/admin/commissions`: chính sách trước đơn đầu tiên, đối soát theo kỳ, CSV và nhắc phí trên sàn.
- Seller chủ tài khoản → `/seller/commissions`: chấp nhận chính sách, cấu hình duyệt, thông báo và bảng đối soát. Trong đơn `/seller/sales/:id`, tab Hoa hồng VYGO hiển thị phí từng đơn.
- Admin nhập tỷ lệ thỏa thuận thực tế; không seed tỷ lệ thương mại mặc định vào dữ liệu thật.

API Admin nằm tại `/api/v1/admin/marketplace`, API Seller về phí tại `/api/v1/marketplace`. Quyền Admin được kiểm tra tại cả controller và service. Màn giám sát không mở quyền xem báo giá nháp hoặc ghi chú chi phí nội bộ.

## Giới hạn và hướng tiếp tục

1. Thực thu hiện dựa xác nhận/chứng cứ các bên; chưa có ngân hàng tự động xác thực. Cần quy trình đối soát, gian lận và khiếu nại phí phù hợp.
2. Đã có phí theo đơn, statement theo kỳ, CSV và nhắc trong sàn. Thu phí gộp nhiều đơn, cấn trừ/trả phí dư cho Seller và dashboard doanh thu toàn sàn chưa triển khai.
3. Luồng chuẩn đã chuyển sang đặt/giao/nhận/thu/hoàn theo đơn, không bắt hóa đơn; tuyến chứng từ cũ ở phần nâng cao để giữ dữ liệu và đối soát tương thích. Nhắc tự động/email vẫn là phần tích hợp sau.
4. Sổ kho, giá vốn, bút toán, khai thuế và phát hành hóa đơn của doanh nghiệp không phải lõi VYGO. Chỉ nối hệ thống ngoài khi phục vụ giao dịch/đối soát của sàn; không mở rộng ERP theo quán tính tài liệu FAST.
