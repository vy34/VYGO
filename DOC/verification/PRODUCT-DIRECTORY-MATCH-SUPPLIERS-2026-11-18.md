# Đồng bộ trang sản phẩm với mẫu trang nhà cung cấp

Trang `/products` dùng bố cục `directory-grid` của `/suppliers`: tiêu đề/giới thiệu và bộ lọc ở cột trái; tìm kiếm, sắp xếp, chuyển dạng xem, nhóm nông sản và kết quả ở cột phải. Đã bỏ banner lớn và phần giới thiệu nguồn cung phía trên.

Mặc định là danh sách và sắp xếp theo cấp xác minh cao nhất, đồng bộ với hình mẫu. Mã `view=grid` và tiêu chí sort hiện có vẫn được tôn trọng. Thẻ danh sách dùng cùng nền kem, đường đồng mức, ảnh nhỏ bo vòm, viền cong và nút tròn màu vàng. Kích thước ngoài thẻ cố định: 176px desktop, 228px mobile. Dạng lưới vẫn có thẻ cố định riêng.

Sidebar có tìm kiếm nhóm nông sản, nhóm danh mục thu gọn/mở rộng và các checkbox tiêu chí. Giữ nguyên hợp đồng lọc đơn của API sản phẩm cho danh mục, thị trường và cấp tối thiểu. Không dùng số đếm nhà cung cấp để giả làm số lượng sản phẩm. Chọn seller vẫn có thông tin seller gọn ở sidebar và liên kết về tất cả nguồn hàng.

Kiểm chứng Chrome ẩn: mặc định list, tìm kiếm, checkbox danh mục, xóa lọc giữ seller, phục hồi trạng thái rỗng, lưới/list desktop và mobile, dialog lọc/Escape, phân trang, tiếng Anh ở 320px, dữ liệu tên/giá/MOQ dài không làm giãn thẻ. Không tràn ngang. Frontend build thành công.

Ảnh kiểm chứng và script local tại `.local/product-directory-match/`. `desktop-all.png` là trang tổng theo bố cục mới; `desktop-supplier.png` là danh mục theo seller; có thêm ảnh grid/mobile và bản tiếng Anh.
