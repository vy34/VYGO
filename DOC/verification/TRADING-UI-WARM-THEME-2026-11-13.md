# Đồng bộ giao diện giao dịch VYGO — 13/11/2026

Áp dụng cho RFQ, báo giá, đơn hàng, thanh toán/hoàn tiền, theo dõi đơn Admin, chính sách và đối soát hoa hồng, thông báo và hộp xác nhận thao tác.

## Bộ giao diện

- Nền kem ấm, mặt giấy trắng ngà, viền trung tính; giữ xanh thương hiệu cho chữ và thao tác chính, vàng cho thông báo và điểm nhấn.
- Font sans dùng token VYGO cho nội dung/form/bảng, Lora cho tiêu đề trang. Sửa các nhãn tiếng Việt bị mất dấu trong trạng thái đơn và tab hoa hồng.
- Ô nhập, select, textarea, file input và lookup dùng chung viền, bo góc, trạng thái focus/lỗi/chỉ đọc/khóa. Không đổi chiều rộng chuẩn text 480, standard 320, code 240, short 160; co theo không gian có sẵn.
- Phân biệt nút thao tác chính, nút phụ, thao tác từ chối/hủy và trạng thái vô hiệu hóa. Trạng thái có chữ kèm màu, không chỉ biểu thị bằng màu.
- Bảng dùng nền tiêu đề kem, dòng xen kẽ nhẹ, dòng được chọn xanh nhạt; cột tiền căn phải. Bảng rộng cuộn trong khung riêng.
- Mobile xếp nhãn trên ô nhập, vùng chạm nút 44px, input 16px. Giữ layout nhãn trái trên desktop. Trang Admin có khoảng lề nhất quán với Buyer/Seller.
- Lookup mặt hàng dùng đủ chiều ngang, popup dùng cùng bảng màu. Bản in RFQ/báo giá dùng chung font sans và màu thương hiệu, nền giấy trắng.

Token màu mới nằm trong `VYGO_FE/src/shared/styles/theme.css`; quy tắc áp dụng trong `sales.css` và `rfq-document.css`. Các token giao dịch được tách riêng để giữ bề mặt xanh nhạt đã có ở onboarding.

## Kiểm tra

- Frontend production build và lint thành công; vẫn còn cảnh báo React/hooks và bundle lớn đã có trong dự án.
- Chrome: RFQ, báo giá, Buyer đặt hàng, Seller xác nhận, giao nhận, thu tiền theo đơn, hoàn tất, đối soát/nhắc phí, thiết lập Seller, bản in, VI/EN.
- Kiểm tra khung 320/375/768/1440px; không tràn ngang toàn trang và không có JavaScript exception trong các kịch bản smoke.
- Dữ liệu trình duyệt là fixture; không ghi giao dịch tài chính thật. Không thay đổi backend hoặc database trong đợt chỉnh giao diện này.

Ảnh kiểm tra trong `.local/`: `rfq-document-new-1440.png`, `rfq-document-new-320.png`, `sales-register-vi-320.png`, `marketplace-v2-order-1440.png`, `marketplace-v2-statements-1440.png`, `marketplace-v2-statements-vi-320.png`.
