# Trang tổng quan cho khách chưa đăng nhập

Ngày: 09/11/2026. Theo ảnh tham khảo do chủ dự án cung cấp; giữ tên VYGO, màu xanh nông nghiệp và phạm vi nghiệp vụ của đặc tả.

## Nội dung

- Header với điều hướng đến các mục trên trang, đổi ngôn ngữ, đăng nhập/đăng ký và menu mobile.
- Hero giới thiệu VYGO, các nhóm người bán và người mua.
- Thay dải kết nối chữ bằng sơ đồ tương tác “Khơi nguồn Việt. Mở lối giao thương.”: minh họa vùng trồng, biểu tượng nông sản, điểm kết nối VYGO, địa cầu và lựa chọn thị trường. Chọn Cà phê/Gạo/Hạt điều/Trái cây và VN/EU/US sẽ đổi nội dung, đường kết nối nổi bật và đường dẫn khám phá nhà cung cấp.
- Sáu giải pháp; bộ lọc tất cả/người mua/người bán hiển thị lần lượt 6/4/4 nội dung.
- Luồng nội địa Purchase Request và luồng quốc tế RFQ/Quotation, mỗi luồng bốn bước.
- Khám phá bốn cấp L0–L3, nhóm bằng chứng và giải thích phạm vi xác minh.
- FAQ dạng mở/đóng, CTA chọn vai trò và footer điều hướng.
- Đăng ký từ CTA Buyer/Seller chọn sẵn đúng role; query không cho phép chọn Admin.

Không thêm bảng giá, đặt lịch tư vấn, số liệu, lời chứng thực, hồ sơ người bán giả hoặc nút dẫn đến chức năng chưa được triển khai. Các nội dung giải pháp/luồng giao dịch là phần giới thiệu mô hình, không phải xác nhận các module thương mại đã hoàn tất.

## Kiểm tra đã thực hiện

| Hạng mục | Kết quả |
| --- | --- |
| TypeScript strict + Vite production build | Đạt |
| HTTP trang chủ | 200 |
| Chrome desktop 1440/1024px, tablet 768px, mobile 375/320px | Không tràn ngang |
| Chuyển Việt/Anh | Dịch nội dung, giữ tương tác; layout không tràn |
| Lọc giải pháp Buyer/Seller/All | Đúng số lượng và nhóm đối tượng |
| Chuyển luồng nội địa/quốc tế | Đúng bốn bước và mô tả |
| Chọn L0/L1/L2/L3 | Đúng nội dung và bằng chứng từng cấp |
| FAQ | Mở/đóng đúng |
| Menu mobile | Mở/đóng, Escape đóng và trả focus; chọn mục đóng menu |
| Liên kết mục trong trang | Có target tồn tại |
| CTA Buyer/Seller | Tới /register và chọn sẵn role đúng |
| Khách chưa đăng nhập, API chưa chạy | Trang tổng quan hiển thị và tương tác bình thường |
| JavaScript | Không có uncaught exception |

Ảnh local (ignored): `.local/overview-desktop.png`, `.local/overview-desktop-top.png`, `.local/overview-mobile.png`, `.local/overview-mobile-top.png`.

Kiểm thử trình duyệt dùng Chrome trên máy tính với kích thước màn hình mô phỏng; chưa thử điện thoại vật lý. Không thay đổi Backend, database hoặc khởi động API trong lần triển khai giao diện này.

## Cập nhật sơ đồ khám phá kết nối

Tham khảo cách đưa nhóm sản phẩm vào hành trình khám phá trên [Tridge](https://www.tridge.com/) và phân nhóm hàng trên [Faire](https://www.faire.com/). Hình vẽ, bố cục và biểu tượng của khối mới được viết riêng bằng SVG/CSS cho VYGO; không dùng ảnh/logo bên ngoài, thư viện animation hay WebGL.

- Khách có thể mở `/suppliers?category=coffee&market=VN` và 11 tổ hợp còn lại; tất cả dùng mã taxonomy hiện có. Đây là bộ lọc tìm kiếm, không phải số liệu hoặc cam kết có nguồn cung.
- Đường kết nối được vẽ trong 1,3 giây khi đổi lựa chọn; không lặp vô hạn. `prefers-reduced-motion` tắt animation và transition.
- Nội dung nguồn hàng và địa cầu là minh họa, không hiển thị số giao dịch, huy hiệu xác minh hoặc trạng thái giao dịch trực tiếp.
- Bố cục ngang trên desktop và dọc trên điện thoại; nhóm nút dùng `aria-pressed`, nhóm lựa chọn có nhãn và kết quả có `aria-live`.
- `npm run build`: đạt. Chrome headless: kiểm tra không tràn/clipping tại 1920/1440/1024/768/720/600/375/320 px; cả Việt/Anh; đủ 12 tổ hợp; điều hướng nhà cung cấp giữ category/market; không yêu cầu đăng nhập khi chỉ xem danh sách; không có JavaScript exception.
- Kiểm tra UI sử dụng API fixture trong Chrome riêng, không ghi SQL. Script local: `.local/connection-explorer-smoke.mjs`. Ảnh local: `.local/connection-desktop.png`, `.local/connection-mobile.png`, `.local/connection-hero.png`.

### Nâng cấp bằng ảnh chụp thực tế

- Thay biểu tượng nông sản và vùng trồng vẽ bằng ảnh stock chụp thật: cà phê rang, gạo trắng, hạt điều trong bát, xoài trong giỏ và ruộng bậc thang. Nguồn, tác giả và giấy phép ghi trong `VYGO_FE/public/images/connection/CREDITS.md`. Ảnh được kiểm tra trực quan trước khi đưa vào giao diện.
- Mỗi nút chọn có ảnh thu nhỏ; thẻ nông sản chuyển ảnh theo lựa chọn, có mô tả ảnh Việt/Anh và nhãn ảnh minh họa. Các ảnh không phải hồ sơ nhà cung cấp hoặc bằng chứng xuất xứ. Không đưa lại hai dòng nhóm người dùng hoặc nút khám phá cách hoạt động đã được yêu cầu bỏ ở hero.
- Khối có nền trắng cho tiêu đề và hành động, ảnh vùng trồng hòa vào sơ đồ kết nối, thẻ ảnh và nút khám phá rõ hơn; desktop bố cục ngang, điện thoại bố cục dọc. SVG còn dùng cho logo/địa cầu/đường nối. Ảnh chuyển bằng opacity; chế độ giảm chuyển động tắt transition và animation.
- Năm JPEG được lưu trong frontend, tổng 456.506 byte. Các ảnh sản phẩm rộng 640 px, ảnh vùng trồng rộng 1100 px; không gọi ảnh ngoài khi người dùng mở trang. Ảnh vùng trồng dùng lazy loading; kích thước khung ảnh cố định tránh nhảy bố cục.
- TypeScript/Vite production build đạt. Chrome headless kiểm tra ảnh thu nhỏ và ảnh sản phẩm tải đầy đủ, ảnh vùng trồng tải thành công; đủ 12 tổ hợp đổi đúng ảnh/mô tả/link; chỉ ảnh được chọn xuất hiện trong cây trợ năng. Việt/Anh không tràn ở các kích thước đã kiểm tra từ 320 đến 1920 px; giảm chuyển động và liên kết bộ lọc tiếp tục đạt. Không có JavaScript exception. Browser QA dùng API fixture, không đổi Backend/SQL.
- Ảnh kiểm tra mới: `.local/connection-photos-desktop.png`, `.local/connection-photos-mobile.png`, `.local/connection-photos-mobile-en.png`.

## Cập nhật giao diện giải pháp và quy trình

- “Giải pháp” dùng hai ô nổi bật và bốn ô nhỏ trên desktop, có minh họa riêng cho hồ sơ, nhu cầu mua, cấp xác minh, điều kiện giao thương, tìm đối tác và theo dõi thỏa thuận. Bộ lọc giữ đúng 6/4/4 nội dung; hai vai trò không bị lẫn khi lọc.
- Liên kết mỗi giải pháp chỉ mở chức năng công khai đã có: danh sách nhà cung cấp, mục xác minh hoặc mục giải thích quy trình. Hình hồ sơ/biểu mẫu là minh họa bằng HTML/SVG, không phải dữ liệu mẫu thật hay biểu mẫu giao dịch.
- “Cách hoạt động” đổi sang nền xanh đậm, có lựa chọn nội địa/quốc tế, bốn nút bước, bảng chi tiết kèm ba điều cần làm rõ và kết quả của từng bước. Nút trước/sau có giới hạn; đổi luồng quay về bước đầu. Người dùng chủ động khám phá, không tự chạy hoặc gửi giao dịch.
- Bố cục xếp lại cho tablet và điện thoại, có nhãn nhóm lựa chọn, `aria-pressed`, vùng cập nhật `aria-live`, focus bàn phím và hỗ trợ giảm chuyển động. Việt/Anh dịch cả minh họa lẫn nội dung chi tiết.
- Kiểm tra Chrome headless: không tràn/clipping tại 1920/1440/1024/768/600/375/320 px; đủ tám bước, nội dung khớp bước đang chọn, chuyển luồng/reset, nút trước/sau và giới hạn đầu/cuối; chọn bước bằng Enter; liên kết tới đúng mục xác minh/quy trình/danh sách. Không có JavaScript exception.
- TypeScript + Vite production build: đạt. Browser QA dùng API fixture trong phiên Chrome riêng; không thay đổi SQL hoặc Backend. Script local: `.local/showcase-browser-smoke.mjs`. Ảnh: `.local/solutions-desktop.png`, `.local/journey-desktop.png`, `.local/solutions-mobile.png`, `.local/journey-mobile.png`.
