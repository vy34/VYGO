# Luồng bán hàng theo đơn — 21/11/2026

## Phạm vi

Triển khai trên nền RFQ, báo giá, hợp đồng khung và đơn hàng hiện hữu. Buyer trả tiền trực tiếp Seller; hoa hồng Seller–VYGO độc lập với việc hoàn tất giao dịch Buyer–Seller.

Không ghi đè hoặc tái tạo dữ liệu cũ. Các tính năng mới dùng các bảng chứng từ, dòng hàng, sự kiện, vụ việc và lịch nhắc đã có. Không thêm migration cho các thay đổi của ngày 21/11; các migration lịch thanh toán đang có trong workspace vẫn là điều kiện của chức năng lịch nhắc.

## Quy tắc thực hiện

1. Buyer gửi đặt hàng; Seller xác nhận nguyên bản thì đơn được chốt. Seller thay điều kiện trước chốt thì Buyer phải chấp thuận lại.
2. Lịch thanh toán kế thừa từ nguồn, có mẫu trả trước 100%, cọc rồi trả khi nhận đủ, cọc rồi trả sau, trả từng lần nhận hoặc lịch riêng.
3. Khoản bắt buộc trước giao phải được Seller xác nhận thực nhận đủ. Minh chứng Buyer gửi chưa mở khóa giao. Có thể chuẩn bị phiếu giao trước, nhưng API chặn xác nhận giao khi thiếu tiền. Gợi ý trên đơn không mời giao khi đang thiếu cọc.
4. Chủ tài khoản/người có thẩm quyền có thể cho giao ngoại lệ, có lý do. Ngoại lệ hiện trên lịch và mất hiệu lực khi lịch được hai bên thay đổi. Tiền phải trả không bị xóa.
5. Buyer xác nhận hàng thực nhận theo từng đợt, từng dòng. Mặc định điền phần chưa nhận; nhận một phần, không đạt hoặc chờ kiểm đều được hỗ trợ.
6. Nhận không đạt tự mở vụ việc và treo đơn. Chưa nhận/kiểm xong thì không hoàn tất được, kể cả đơn cũ không có lịch cấu trúc. Đơn đã hoàn tất trước đây giữ nguyên lịch sử.
7. Không lập trả hàng từ lượng chưa nhận. Phiếu trả được xác nhận bởi phía đối tác, người lập không tự xác nhận yêu cầu của mình.
8. Trả hàng giảm tiền phải trả; tiền thu dư cần phiếu hoàn và Buyer xác nhận thực nhận. Đổi hàng giữ nghĩa vụ tiền, chỉ mở lượng giao thay thế tương ứng hàng trả đã xác nhận. Tiến độ đơn tính lượng còn lại sau đổi để tránh giao vượt hoặc tính tiền hai lần.
9. Hai bên có thể thống nhất giữ hàng không đạt và giảm giá trong vụ việc. Giá trị và việc chấp nhận chất lượng chỉ có hiệu lực sau xác nhận đối tác. Giữ nguyên giá trên chứng từ gốc; lưu phương án đã thống nhất trong lịch sử. Thu dư phát sinh phải hoàn tiền riêng.
10. Điều chỉnh giá/lượng trước bước thực hiện dùng đề xuất có so sánh trước/sau. Sau khi đã có chứng từ thực hiện, giá/lượng gốc được giữ; dùng trả hàng, đóng phần còn lại hoặc giảm giá qua vụ việc. Địa chỉ/ngày giao có thể đề xuất cho các đợt lập sau khi được chấp thuận.
11. Đóng phần còn lại cần đồng ý hai bên; không xóa hàng đã giao và tiền còn phải trả. Chặn đóng khi còn đề xuất đơn/lịch thanh toán để tránh làm đề xuất không xử lý được. Đơn đóng chưa hoàn tất có thể được người có thẩm quyền mở lại để xử lý, không phụ thuộc hạn báo giá ban đầu.
12. Hoàn tất cần hàng và chất lượng đã đối soát, tiền và hoàn tiền xong, không còn vụ việc hay đề xuất đang chờ, hai bên xác nhận cùng tập bằng chứng.

## Hạn và nhắc thanh toán

- Hạn theo ngày và múi giờ thỏa thuận. Mốc nhận hàng lấy ngày thực nhận, không lấy ngày Seller khai giao.
- Chưa có mốc nhận thì chưa đặt hạn cho phần đó; không coi số dư chưa đến hạn là quá hạn.
- Mốc nhận đủ đã phát sinh được giữ lại khi có đổi hàng; không tự xóa hoặc bắt đầu lại hạn cũ. Muốn gia hạn phải có thỏa thuận lịch mới.
- Nhắc trong ứng dụng trước hạn tối đa 3 ngày, ngày đến hạn, sau hạn 1 ngày và theo tuần sau đó.
- Khoản có minh chứng chờ đối soát nhắc Seller; chỉ nhắc Buyer phần chưa khai báo. Thanh toán đủ tự dừng nhắc đợt đó.
- Nhật ký nhắc có khóa duy nhất theo đơn, phiên bản lịch, đợt, hạn và giai đoạn để tránh gửi trùng. Đổi lịch chỉ có hiệu lực sau đồng ý hai bên và sinh chu kỳ nhắc theo lịch mới.
- Worker chạy mỗi 15 phút khi API đang hoạt động. Thông báo ghi tên đợt, tiền và hạn. Không gửi email/push/ngân hàng tự động trong phạm vi tích hợp hiện tại.
- Đơn cũ chỉ có điều khoản văn bản không được tự suy diễn hạn hoặc số tiền cọc; hiển thị cảnh báo và có đường đề nghị bổ sung lịch.

## Giao diện

- Đơn có một việc tiếp theo theo người đang đăng nhập, với các nghĩa vụ song song trong phần mở rộng.
- Tách trạng thái giao nhận và thanh toán. Header chỉ giữ đối tác và giá trị cần đối soát; điều kiện giao dịch và nguồn có phần mở rộng.
- Bộ lọc công việc: Cần tôi xử lý, Chờ đối tác, Sắp/Đến hạn, Quá hạn, Có vấn đề. Lọc trên server trước phân trang, có kiểm tra quyền và tổng số kết quả.
- Giao nhận hiển thị từng đợt với nút nhận, trả, kiểm ngay tại đợt. Thanh toán liên kết đúng đợt và điền sẵn tiền còn thiếu.
- Form giao hàng, trả hàng và thanh toán kế thừa dữ liệu nguồn. Không yêu cầu nhập lại thị trường, tiền tệ hay hạn xác nhận thương mại ở các bước thực hiện.
- Một nhật ký chung cho đơn và chứng từ sau; dữ liệu JSON dùng lưu bằng chứng được chuyển thành nội dung dễ đọc.
- Giao diện nhận hàng và điều chỉnh dùng dialog riêng, hỗ trợ bàn phím và kích thước 320–1440px.

## Kiểm chứng

- Kết quả cuối: **503/503 test BE đạt**, FE build thành công, hai kịch bản trình duyệt đạt. Build FE còn cảnh báo kích thước bundle; không có lỗi TypeScript hoặc lỗi build.
- BE: kiểm tra toàn bộ `VYGO.Tests`; test mới trong `OrderExperienceWorkflowTests.cs` bao phủ cọc nhiều lần, minh chứng chưa phải tiền thực nhận, giao ngoại lệ, nhận từng phần, chống nhận trùng, kiểm chất lượng, phân quyền, điều chỉnh hai bên, đổi hàng, giảm giá, hoàn tiền, nhắc hạn và khóa đóng khi còn đề xuất.
- FE: `npm run build` gồm kiểm tra TypeScript.
- Trình duyệt với API giả lập: `scripts/order-experience-browser-smoke.mjs` và `scripts/order-guidance-browser-smoke.mjs`; kiểm tra thao tác và payload, không tràn trang ở 320/375/768/1440px, VI/EN và lỗi JavaScript.
- Test BE dùng cơ sở dữ liệu kiểm thử của repository; kiểm tra trình duyệt giả lập không thay thế nghiệm thu FE–BE trên dữ liệu triển khai thực.

## Giới hạn cần biết

- Nguồn xác nhận tiền hiện vẫn là người dùng và minh chứng; chưa tích hợp đối soát ngân hàng.
- Đổi hàng hiện là giao thay thế cùng mặt hàng/quy cách. Đổi sang sản phẩm khác hoặc bổ sung hàng mới cần giao dịch/báo giá mới có thỏa thuận rõ.
- Bộ lọc công việc tính từ chứng từ hiện tại để giữ tính đúng. Với nhiều đơn đang mở, cần bổ sung bảng tổng hợp được cập nhật theo sự kiện để giảm truy vấn trước khi mở rộng quy mô lớn.
- Chưa tự triển khai email/push, cấu hình lịch nhắc riêng từng doanh nghiệp, hàng tồn kho, phát hành hóa đơn hay ERP.
