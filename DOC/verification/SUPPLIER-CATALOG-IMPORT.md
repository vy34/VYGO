# Bổ sung danh mục nhà cung cấp local

Đã nhập vào database local VYGO: 3 nhà cung cấp, 30 sản phẩm. Backend build thành công với 0 cảnh báo/lỗi. Chạy lại lệnh trả về 0 nhà cung cấp và 0 sản phẩm mới. Đã kiểm tra API danh sách/chi tiết nhà cung cấp và sản phẩm: mỗi doanh nghiệp có đúng 10 sản phẩm công khai, mã số doanh nghiệp điền đúng và cấp xác minh L0. Hồ sơ Lộc Trời có sẵn vẫn giữ nguyên.

Nguồn được đối chiếu ngày 13/11/2026. Bộ dữ liệu trình diễn nội bộ dùng thông tin doanh nghiệp công khai; không đại diện cho việc các doanh nghiệp này đăng ký, ủy quyền hoặc được VYGO xác minh.

| Doanh nghiệp | Mã số doanh nghiệp | Sản phẩm |
| --- | --- | --- |
| CÔNG TY CỔ PHẦN VINAMIT | 3700247713 | 10 |
| CÔNG TY CỔ PHẦN NAFOODS GROUP | 2900326375 | 10 |
| CÔNG TY CỔ PHẦN THỰC PHẨM XUẤT KHẨU ĐỒNG GIAO | 2700224457 | 10 |

Nguồn tên pháp lý, thông tin liên hệ và sản phẩm: [Vinamit](https://www.vinamit.com.vn/), [điều khoản Nafoods](https://nafoodsconsumer.com/pages/chinh-sach-chung-nafoods), [danh mục IQF Nafoods](https://www.nafoods.com/danh-muc/iqf-fruits-vegetables/), [danh mục Nafoods trang 4](https://www.nafoods.com/shop-2/page/4), [DOVECO](https://www.doveco.com.vn/), [thông tin đăng ký Đồng Giao](https://dulieuphapluat.vn/cong-cu/ma-so-thue/2700224457-cong-ty-co-phan-thuc-pham-xuat-khau-dong-giao.html).

File `VYGO_BE/VYGO_BE/Data/supplier-catalog.json` giữ nguồn của từng hồ sơ. Một số địa chỉ công khai có thể khác địa chỉ đăng ký hiện tại sau thay đổi địa giới; khi duyệt cần đối chiếu giấy gốc và kết quả tra cứu trực tiếp từ cổng quốc gia.

Chạy thủ công từ thư mục gốc:

```powershell
dotnet run --project VYGO_BE/VYGO_BE --launch-profile http -- --import-suppliers
```

Lệnh chỉ cho phép môi trường Development, dùng connection string của API, không khởi động web server, không chạy tự động khi mở ứng dụng. Toàn bộ lần nhập nằm trong một transaction. Chạy lại không tạo thêm dữ liệu; bổ sung công suất, năng lực và thị trường còn trống cho đúng các tài khoản nhập trước đó, giữ nguyên giá trị đã khai báo và trạng thái duyệt. Nếu trùng doanh nghiệp đã tồn tại hoặc danh mục đã bị thay đổi số lượng, lệnh dừng để tránh ghép nhầm tài khoản.

Tên hiển thị không chứa TEST, demo hoặc mẫu. Hồ sơ và sản phẩm được công khai trong database local ở L0; tên pháp lý, mã số doanh nghiệp, website, email công khai được điền sẵn. Tài khoản quản lý dùng địa chỉ thuộc miền `.invalid`, không có mật khẩu và không xác nhận email; không gửi email, không chiếm dụng địa chỉ đăng nhập của doanh nghiệp thật.

Không tạo giấy đăng ký, tệp chứng nhận, dấu, chữ ký hoặc lịch sử duyệt. Hồ sơ chưa có minh chứng nên chưa xuất hiện trong hàng đợi L1/L2. Muốn trình diễn duyệt cần đăng nhập tài khoản chủ hồ sơ đã được cấp quyền hợp lệ, tải giấy thật và nộp qua luồng hiện có. Tra cứu mã số doanh nghiệp thành công không tự thay thế giấy tờ hoặc quyết định duyệt.

Giá và công suất từng sản phẩm không được bịa thêm. MOQ khởi tạo là một đơn vị để danh mục có thể hiển thị, không phải báo giá/cam kết của doanh nghiệp. Các quy cách chưa được xác nhận để trống và cần xác nhận lại khi yêu cầu báo giá. Không đưa bộ dữ liệu này lên môi trường vận hành như tài khoản doanh nghiệp đã đăng ký.

Công suất tổng tham khảo được quy đổi sang tấn/tháng và ghi rõ cơ sở trong mục Năng lực: Vinamit 600 (20 tấn/ngày × giả định 30 ngày), Nafoods 5.000 (mức cơ sở 60.000 tấn/năm / 12), DOVECO 11.333,333 (136.000 tấn/năm / 12). Đây là năng lực chế biến hệ thống tham khảo, không phải số lượng hàng có thể giao, không phân bổ giả định sang từng SKU. Nguồn: [Vinamit](https://www.sourceready.com/supplier/detail/vinamit-joint-stock-company), [Nafoods](https://www.nafoods.com/value-chain/), [DOVECO](https://www.doveco.com.vn/blogs/su-kien/hanh-trinh-70-nam-doveco-hinh-mau-chuyen-doi-nong-truong-quoc-doanh-s). Thị trường hướng đến được bổ sung ở hồ sơ, sản phẩm và bản khai onboarding; không hàm ý sản phẩm đã có chứng nhận nhập khẩu vào từng thị trường.
