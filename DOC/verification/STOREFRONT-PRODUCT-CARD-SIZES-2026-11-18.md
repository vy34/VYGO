# Cố định kích thước thẻ sản phẩm trong gian hàng

Ghi nhận bố cục ban đầu. Bố cục mới tiếp tục giữ kích thước cố định, đồng thời gom nhóm thông tin và chuẩn hóa ảnh; xem [bản điều chỉnh](STOREFRONT-CARD-POLISH-2026-11-18.md).

Thẻ sản phẩm trong tab Nông sản của các trang nhà cung cấp có chiều cao 560px và chiều rộng tối đa 360px; chiều rộng thu nhỏ theo màn hình khi cần. Số lượng sản phẩm và độ dài nội dung không làm thay đổi kích thước thẻ ở cùng cỡ màn hình.

Ảnh có khung cao 160px. Phần thân chia các hàng cố định cho tên, địa phương, đánh giá, giá, quy cách/năng lực, MOQ/cấp xác minh và nút xem sản phẩm. Các hàng vẫn giữ khoảng trống khi thiếu thông tin. Nút cao 40px, nằm ở vị trí 505px tính từ đầu thẻ.

Tên và quy cách dài giới hạn 2 dòng. Các giá trị một dòng được rút gọn khi vượt khung. Tooltip giữ tên/quy cách đầy đủ; người dùng mở chi tiết để đọc toàn bộ nội dung. Dữ liệu sản phẩm không bị cắt hoặc sửa trong database.

Kiểm chứng Chrome ẩn trên website đang chạy: cả 4 seller, các chiều rộng 1625, 1024, 768, 375 và 320px. Đã kiểm tra dữ liệu thực, trường hợp bỏ thông tin tùy chọn và nội dung tên/quy cách dài trong DOM riêng của phiên kiểm tra. Kích thước thẻ, ảnh và vị trí nút không đổi; không tràn ngang, không tràn nội dung phần thân. Frontend production build thành công.

Kết quả đo tại `.local/company-media/fixed-card-sizes.json`; screenshot `fixed-cards-1625.png` và `fixed-cards-375.png` trong cùng thư mục.
