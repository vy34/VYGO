# 01 — Căn cứ quy trình FAST

Đối chiếu ngày 13/11/2026. Bản diễn giải ngắn, không sao chép toàn bộ hướng dẫn FAST. Các liên kết là nguồn chính thức Fast Business Online. Nội dung áp dụng cho VYGO được viết riêng tại [tài liệu 02](FAST-SALES-02-BUSINESS.md).

## Nguồn đã đọc và kết luận dùng làm căn cứ

### F01 — Bán hàng có báo giá

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/quy-trinh-ban-hang-co-bao-gia/), trang ghi cập nhật 21/10/2025.

Chuỗi chính gồm báo giá, đơn hàng, giao hàng, xuất kho, hóa đơn, thu tiền và đóng. Có phê duyệt và chức năng lấy dữ liệu chứng từ trước. Khi lập đơn, người dùng có thể chọn dòng từ nhiều báo giá đã duyệt. Xuất bán có thể chia nhiều lần. Đóng báo giá ngăn việc lấy dữ liệu tiếp; đóng đơn có thể được đảo bằng bỏ đóng. Nguồn hướng dẫn theo một tình huống cụ thể, không chứng minh mọi doanh nghiệp phải đi cùng thứ tự.

### F02 — Tổng quát bán hàng

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/quy-trinh-ban-hang-tong-quat/), trang ghi cập nhật 21/10/2025.

Hợp đồng khung là nhánh tùy chọn. Nguồn ghi rõ một báo giá có thể sinh nhiều hợp đồng nhưng chỉ chuyển thành một đơn hàng; một hợp đồng có nhiều đơn con. Phiếu giao hàng và phiếu xuất bán có vai trò riêng; không lấy cả hai làm hai lần giảm kho. Có biến thể hóa đơn trước hoặc sau xuất kho. Đây là căn cứ chọn nhánh nhiều đơn qua hợp đồng khung cho VYGO.

### F03 — Duyệt báo giá

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/duyet-bao-gia/), trang ghi cập nhật 14/10/2025.

Các mốc được mô tả là lập, chờ duyệt, duyệt, chuyển đơn hàng, đóng. Báo giá đã chuyển đơn hoặc đóng bị khóa. Bỏ duyệt/hủy báo giá đã duyệt bị chặn sau khi đơn hàng kế thừa đã lưu. Chuyển sang hợp đồng không tạo cùng thay đổi trạng thái như chuyển trực tiếp sang đơn. Có xem lịch sử duyệt và cấu hình cho phép duyệt lại.

### F04 — Duyệt đơn hàng

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/duyet-don-hang/), trang ghi cập nhật 17/10/2025.

Đơn có các mốc lập, chờ duyệt, duyệt, treo, đang xuất, hoàn thành, đóng. Hoàn thành theo mô tả này phản ánh lượng xuất, không tự chứng minh đã thu đủ tiền. Đơn đã có phiếu xuất/hóa đơn kế thừa không được bỏ duyệt. Hợp đồng và đơn dùng chung chức năng trong FAST nhưng phân biệt mã giao dịch và có thể khác tuyến duyệt.

### F05 — Quy trình duyệt tổng quát

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/cac-lluan-ve-qtrinh-duyet-ctu/).

Hỗ trợ định tuyến theo điều kiện doanh nghiệp, nhiều cấp, ủy quyền, thông báo và duyệt lại. Tài liệu đề cập cả tuần tự và song song. Quyền sửa trong lúc duyệt là quyền cấu hình riêng. Không được suy ra mọi người có vai trò quản trị đều được sửa hoặc phê duyệt mọi chứng từ.

### F06 — Chiết khấu từ báo giá

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/quy-trinh-ban-hang-tu-bao-gia/), trang ghi cập nhật 03/12/2025.

Chiết khấu trên báo giá có tính chất tham khảo. Lập đơn với lượng khác phải tính lại theo số liệu đơn; phần kế thừa từ báo giá không có nghĩa mang nguyên kết quả chiết khấu. Hóa đơn có phân bổ chiết khấu theo phần lượng được lấy. Chiết khấu kỳ, bộ sản phẩm và hàng tặng có xử lý riêng.

### F07 — Cập nhật giá bán

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/cap-nhat-gia-ban/), trang ghi cập nhật 25/09/2025.

Giá gợi ý theo chính sách, mặt hàng, thời điểm hiệu lực và tiền tệ. Nguồn mô tả giá khai báo chưa gồm VAT; có tham số giải quyết nhiều chính sách đồng thời. VYGO cần lưu dấu vết giá được chọn thay vì mỗi lần xem lại tra giá hiện tại.

### F08 — Xử lý đơn hàng treo

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/xu-ly-don-hang-treo/), trang ghi cập nhật 17/10/2025.

Treo có thể trực tiếp hoặc do kiểm tra công nợ. Có hàng đợi xử lý, duyệt bỏ treo và bỏ duyệt theo chức năng đã xử lý. Trang có một dòng về quyền treo/bỏ treo kèm dấu hỏi; cần xác minh thay vì coi đó là hướng dẫn quyền chắc chắn. Không lấy số công nợ không đầy đủ trên marketplace làm công nợ toàn doanh nghiệp.

### F09 — Hợp đồng khung

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/ban-hang-theo-hop-dong-khung/), trang ghi cập nhật 21/10/2025.

Hợp đồng quản lý khối lượng, giá trị, thời hạn cho cung cấp dài hạn; đơn con thực hiện theo đợt. Có duyệt hợp đồng trước khi dùng làm nguồn đơn hàng. Đóng hợp đồng ngăn lấy dữ liệu mới nhưng vẫn giữ lịch sử tra cứu. FAST dùng mã giao dịch 2 cho hợp đồng và 1 cho đơn trong quy trình này; đó không phải yêu cầu bắt buộc về schema VYGO.

### F10 — Thu tiền ngay

[Nguồn FAST](https://fbohelp.fast.com.vn/fbohelp/ban-hang-thu-tien-ngay/), trang ghi cập nhật 27/02/2026.

Nguồn mô tả hóa đơn, thu tiền và cấu hình tránh ghi nhận kế toán hai lần. Có khác biệt giữa theo dõi chi tiết theo hóa đơn và phương thức hạch toán. VYGO phải phân biệt chứng từ thanh toán tham chiếu với bút toán ghi sổ; không sao chép sơ đồ tài khoản thành chức năng mặc định khi chưa xây phân hệ kế toán.

## Các điểm phải làm rõ để không hiểu sai FAST

| Mã | Điểm cần chú ý | Cách xử lý trong đặc tả VYGO |
| --- | --- | --- |
| G01 | F01 cho gom nhiều báo giá vào một đơn; F02 giới hạn chiều ngược lại | Cho nhiều nguồn vào một đơn cùng đối tác; mỗi báo giá chỉ được tiêu thụ trực tiếp bởi một đơn, nếu áp dụng tuyến trực tiếp |
| G02 | F01 có thao tác đóng để ngừng dùng tiếp; chưa nói hết cách giới hạn nguồn đã chuyển đơn | Dùng F02 làm giới hạn trực tiếp; bỏ đóng không xóa quan hệ kế thừa đã có |
| G03 | F05 có cách diễn đạt về song song chưa đủ để kết luận mọi cấu hình là tất cả cùng duyệt hay một người duyệt | VYGO định nghĩa rõ All/Any; đối chiếu cấu hình FAST thực tế trước khi tuyên bố tương thích |
| G04 | F08 có đoạn quyền bỏ treo chưa rõ | VYGO dùng quyền riêng; không cho mọi tài khoản tự bỏ treo |
| G05 | Hình đầu tiên do người dùng gửi ghi trạng thái “Báo giá”, trong khi hướng dẫn F03 dùng tên/mốc khác | Không suy ra enum từ ảnh; giữ nhãn tiếng Việt quen thuộc nhưng mã và chuyển trạng thái theo đặc tả |
| G06 | F02 phân biệt giao hàng, kho thực tế, kho kế toán | Phải xác định chứng từ nào tạo biến động kho; không giảm hai lần |

Không có căn cứ để khẳng định bộ tài liệu này bao phủ mọi cấu hình FAST, mọi mẫu in, mọi tổ hợp chiết khấu hoặc quy trình xuất khẩu. Phần mở rộng nông sản/quốc tế trong VYGO được đánh dấu là yêu cầu VYGO.

## Phạm vi giao diện đã quan sát

Hai ảnh chủ dự án cung cấp là căn cứ trực quan: danh sách dạng bảng và cửa sổ thêm báo giá với thông tin đầu phiếu, tab, lưới dòng hàng, tổng cuối phiếu. Các ảnh trong bài hướng dẫn FAST chưa được dùng để đo kích thước hoặc xác nhận mọi trạng thái tương tác. [Đặc tả FE](FAST-SALES-03-FRONTEND.md) xác định bố cục triển khai VYGO; các màn hình chưa có ảnh được mô tả là thiết kế đề xuất, không gọi là bản sao từng pixel.
