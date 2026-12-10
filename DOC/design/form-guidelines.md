# Quy chuẩn ô nhập VYGO

Yêu cầu giao diện: cùng loại dữ liệu phải có cùng chiều ngang chuẩn ở mọi form. Chiều ngang ô nhập độc lập với chiều ngang form, modal và việc một dòng có một hay hai trường. Không kéo dài ô chỉ vì form còn chỗ trống.

| Nhóm | Chiều ngang chuẩn | Ví dụ |
| --- | --- | --- |
| `text` | 480px | Tên người, doanh nghiệp, sản phẩm, chứng nhận, tổ chức cấp; địa chỉ, website, phạm vi, mô tả |
| `standard` | 320px | Email, điện thoại, danh sách chọn, tệp chứng nhận, mật khẩu |
| `code` | 240px | Mã số thuế, PUC, PHC, số chứng nhận |
| `short` | 160px | Năm, ngày, MOQ, sản lượng, ngân sách |

- Khai báo `data-field-size="text|standard|code|short"` trên phần bao label và control. Dùng token `--vygo-field-width-*` trong `VYGO_FE/src/shared/styles/theme.css`, áp dụng qua `form-field-widths.css`.
- Áp dụng giống nhau cho thêm, sửa, xem; cả người mua và người bán. `full` chỉ quyết định vị trí dòng, không có nghĩa ô nhập giãn hết dòng.
- Chiều ngang thực tế là `min(chiều ngang chuẩn, không gian còn lại)`. Ô chỉ co khi màn hình hoặc cột chứa không đủ chỗ; không nới lớn hơn chuẩn. Ví dụ ô tên trong hàng hai cột của đăng ký có thể co theo cột.
- Ô số lượng trong nhóm số lượng + đơn vị vẫn dùng chiều ngang `short`; phần chọn đơn vị nằm bên cạnh.
- Không áp dụng chuẩn này cho checkbox, radio, thanh tìm kiếm, bộ lọc, button, khung tải ảnh hay bảng hiển thị.
- Với cấp độ xác minh tối thiểu của người mua, giữ độ rộng phần chọn cấp độ; phần mô tả bên cạnh giãn đến mép phải nội dung form, thẳng hàng với nhóm chứng nhận phía dưới. Đây là phần giải thích, không phải một ô nhập.
- Giữ label bên trái và viền dưới ô nhập ở onboarding trên desktop. Giữ nền xanh nhạt và khoảng cách gọn.
- Điện thoại (≤ 600px): mọi form dùng chung một kiểu ô, giống đăng nhập/đăng ký: label phía trên, ô rộng hết hàng, có viền hộp, nền trắng, cao 46px, chữ 16px (để iOS không tự phóng to khi chạm vào ô). Chiều ngang chuẩn theo `data-field-size` chỉ áp dụng từ tablet trở lên. Quy tắc nằm trong `VYGO_FE/src/shared/styles/mobile.css` (nạp cuối cùng trong `main.tsx`); không viết lại kiểu ô riêng cho điện thoại trong CSS của từng tính năng.

Đã áp dụng cho đăng nhập/đăng ký, onboarding hai vai trò, modal sản phẩm/chứng nhận và trình sửa hồ sơ người bán.
