# Gom nhóm thông tin và chuẩn hóa ảnh thẻ trong gian hàng

Điều chỉnh tab Nông sản của hồ sơ nhà cung cấp theo phản hồi về khoảng trống và ảnh chưa đồng bộ.

- Thẻ giữ kích thước cố định: tối đa 360px rộng, 540px cao; khung ảnh 212px, nút xem 42px. Nội dung dài không làm tăng chiều cao.
- Ảnh dùng chung khung liền mép trên thẻ. Ảnh chụp phủ khung; ảnh có nền studio đồng màu được giữ trọn trong khung, lấy màu nền tại góc ảnh để phần lề hòa với ảnh gốc. Nguồn ảnh và dữ liệu trong database không bị thay đổi.
- Địa phương và đánh giá chung một hàng; giá nằm ngay bên dưới.
- Quy cách và năng lực nằm trong một khối nền xanh nhạt, giá trị đặt dưới nhãn để tránh nhãn và giá trị cách quá xa. Trường chưa có dữ liệu hiện “Chưa khai báo”.
- MOQ và cấp xác minh đặt cùng hàng phía trên nút xem. Các thẻ giữ màu nút VYGO thống nhất.
- Tên và quy cách giới hạn 2 dòng; vẫn có tooltip và liên kết sang chi tiết đầy đủ.

Thay đổi giới hạn ở `ProductCard` với chế độ thông tin cung ứng và CSS trang hồ sơ. Catalog tổng, trình sửa và trang chi tiết giữ cách trình bày ảnh riêng.

Kiểm chứng qua Chrome ẩn: 4 seller, 5 cỡ màn hình (1625, 1024, 768, 375, 320px), dữ liệu thực và các trạng thái thiếu/nội dung dài được thay trong DOM kiểm tra. Thẻ, ảnh và nút không đổi kích thước, không tràn phần thân hoặc tràn ngang. Frontend build thành công. Kết quả đo và screenshot nằm trong `.local/card-polish/`.
