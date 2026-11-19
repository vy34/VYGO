# Thiết kế lại danh mục nông sản

Ghi nhận bản thiết kế đầu tiên. Theo hình mẫu mới của người dùng, trang đã được đồng bộ với bố cục danh sách nhà cung cấp; xem [bản điều chỉnh](PRODUCT-DIRECTORY-MATCH-SUPPLIERS-2026-11-18.md).

Trang `/products`, gồm cả bộ sưu tập theo `sellerId`, được thiết kế lại trong dự án React local.

- Phần đầu trang có breadcrumb, tiêu đề gọn, logo/thông tin/ảnh bìa của nhà cung cấp khi chọn một seller và liên kết về hồ sơ.
- Thanh tìm kiếm có nút rõ nhãn; nhóm nông sản có nút lọc nhanh; các điều kiện đang lọc có nhãn để bỏ riêng.
- Sidebar lọc gọn trên desktop; điện thoại mở bộ lọc trong dialog, hỗ trợ Escape và trả focus sau khi đóng.
- Xóa bộ lọc vẫn giữ `sellerId`, chế độ xem và sắp xếp; liên kết Tất cả nông sản cho phép rời bộ sưu tập hiện tại.
- Thẻ ở dạng lưới cố định cao 540px, ảnh 200px, tên và tên nhà cung cấp tối đa 2 dòng. Giá/MOQ dài rút gọn, nút xem luôn giữ vị trí. Dạng danh sách có kích thước cố định riêng cho desktop/mobile.
- Giữ tiếng Việt/Anh, lọc theo nhóm/thị trường/địa phương/cấp xác minh, sắp xếp, phân trang, trạng thái rỗng, lỗi và thử lại. Chuyển lưới/danh sách không tải lại dữ liệu sản phẩm.

Thay đổi chính tại `VYGO_FE/src/features/catalog/pages/ProductsPage.tsx` và stylesheet riêng `product-directory.css`, được giới hạn phạm vi để không ảnh hưởng thẻ trong gian hàng và workspace.

Kiểm chứng Chrome ẩn trên frontend/API local đang chạy:

- Bộ sưu tập Nafoods có đủ 10 sản phẩm, logo và ảnh bìa đúng nguồn dữ liệu.
- Tìm kiếm `IQF mango` trả 1 sản phẩm; xóa lọc khôi phục 10 sản phẩm và giữ seller.
- Bộ lọc không khớp có trạng thái rỗng và khôi phục được.
- Lưới, danh sách, dialog mobile, đóng bằng Escape, catalog tổng và phân trang hoạt động.
- Thẻ giữ nguyên kích thước và vị trí nút khi thay tên/tên seller/giá/MOQ bằng nội dung dài trong DOM kiểm tra; database không bị thay đổi.
- Desktop 1625px, mobile 375px và bản tiếng Anh 320px không tràn ngang.
- `npm run build` thành công.

Ảnh xác nhận trong `.local/catalog-redesign/`: `desktop-supplier.png`, `desktop-list.png`, `desktop-all.png`, `mobile-grid.png`, `mobile-list.png`, `mobile-filters.png` và `mobile-english-320.png`.
