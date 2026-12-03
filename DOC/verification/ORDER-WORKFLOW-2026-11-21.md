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
- Cập nhật 24/11/2026: nhắc khi xác định được hạn, trước hạn 7 và 3 ngày, ngày đến hạn, sau hạn 1/3/7 ngày và theo tuần sau đó. Mỗi khoảng chỉ gửi một lần; nếu worker chạy lại sau gián đoạn thì chỉ nhắc giai đoạn hiện tại.
- Khoản có minh chứng chờ đối soát nhắc Seller; chỉ nhắc Buyer phần chưa khai báo. Thanh toán đủ tự dừng nhắc đợt đó.
- Nhật ký nhắc có khóa duy nhất theo đơn, phiên bản lịch, đợt, hạn và giai đoạn để tránh gửi trùng. Đổi lịch chỉ có hiệu lực sau đồng ý hai bên và sinh chu kỳ nhắc theo lịch mới.
- Worker chạy mỗi 15 phút khi API đang hoạt động. Thông báo ghi tên đợt, tiền và hạn. Email được lưu hàng đợi, thử lại sau 15 phút khi lỗi, có khóa chống gửi trùng; kiểm tra lại lịch, số dư và tiền chờ xác nhận trước khi gửi. Gửi tới email đã xác minh, dùng `PaymentEmail:ApiKey/From/WebsiteUrl` và dự phòng cấu hình `AccountEmail` (`ProductEmail:ApiKey` khi cần). `PaymentPolicy:Enabled=false` tắt worker, dùng trong test tích hợp.
- Đơn cũ chỉ có điều khoản văn bản không được tự suy diễn hạn hoặc số tiền cọc; hiển thị cảnh báo và có đường đề nghị bổ sung lịch.

## Email nhắc giao dịch và lịch nhắc cá nhân

- Seller nhận một email trong 24 giờ cuối của RFQ còn mở và chưa gửi báo giá. Seller nhận email nhắc bàn giao khi còn tối đa ba ngày và vào ngày đến hạn nếu đơn còn hàng chưa bàn giao, không bị giữ và không bị chặn do thanh toán.
- Buyer nhận email trước hạn và trong ngày đến hạn nhận hàng nếu đơn còn hàng đã gửi mà chưa nhận. Worker dùng múi giờ của đơn khi tính ngày, kiểm tra lại hạn, tình trạng giao dịch và email trước khi gửi. Nhắc thanh toán và thông báo quá hạn trên sàn tiếp tục theo quy tắc hiện có.
- Buyer và Seller có thể tạo, sửa, hủy lịch nhắc cá nhân trong **Tài khoản → Lịch nhắc**. Form nhập giờ Việt Nam. Lịch nhắc gửi đến email đăng nhập của tài khoản kể cả khi địa chỉ chưa xác minh. Trạng thái “Đã chuyển dịch vụ email” ghi nhận Resend chấp nhận yêu cầu gửi.
- Migration `AddScheduledReminders` tạo bảng hàng đợi riêng. Worker mặc định bật khi có cấu hình gửi thư. Có thể đặt `ReminderEmail__Enabled=false` để tắt. `ReminderEmail__ApiKey` và `ReminderEmail__From` có thể dùng riêng. Khi để trống, worker dùng cấu hình gửi thư tài khoản và API key của bản tin nếu cần.

## Xử lý thanh toán trễ — cập nhật 24/11/2026

- Hết ngày đến hạn theo múi giờ đã chốt, còn thiếu tiền và chưa gửi bất kỳ hàng nào: tự hủy ở lượt worker tiếp theo. Đóng lượng chưa thực hiện, hủy chứng từ nháp và giải phóng cam kết nguồn. Giữ nguyên phiếu thu/hoàn đã xác nhận và lịch sử. Người mua vẫn xem được đơn bị hủy.
- Đã thu cọc/tiền một phần: hiển thị `CancelledAwaitingSettlement`, theo dõi tiền còn giữ và cho lập hoàn từ phiếu thu cũ; không tự tịch thu cọc. Khi hoàn đủ, trạng thái chờ xử lý được gỡ.
- Có tiền khai báo chờ xác nhận: chưa tự hủy; nhắc người bán đối soát và chỉ nhắc người mua phần chưa khai báo. Khai báo không được coi là tiền thực nhận để khôi phục quyền mua chịu.
- Khi có bất kỳ chứng từ gửi/nhận hàng đã xác nhận, kể cả đang vận chuyển hoặc chỉ giao một phần: không tự hủy toàn bộ; giữ công nợ và chặn xác nhận gửi tiếp khi còn khoản quá hạn.
- Sau gửi hàng, ngày trễ 1 ngừng mua chịu với đúng nhà cung cấp đó; đơn mới phải có lịch thu đủ trước giao. Từ ngày 8 chặn đơn mới với nhà cung cấp đó. Kiểm tra phía server khi lưu đơn, gửi/chốt đơn và xác nhận điều kiện; không chỉ ẩn nút trên giao diện.
- Tab **Công nợ khách hàng** tại `/admin/commissions?tab=debts` hiển thị số tiền còn thiếu ngay khi hết ngày đến hạn thanh toán, kể cả khi đơn đang tạm giữ. Với công nợ đủ điều kiện áp dụng chính sách sau gửi hàng, hệ thống thông báo admin từ ngày trễ 30. Danh sách cũng giữ các đơn tự hủy còn tiền cần hoàn trả; API chỉ admin được đọc. Không tự khóa tài khoản toàn sàn.
- Hạn chế được tính từ công nợ thực tế của cặp khách–nhà cung cấp, tự gỡ khi xác nhận đã thanh toán đủ hoặc lịch gia hạn được bên còn lại chấp thuận. Đề xuất gia hạn chưa được chấp thuận không đổi hạn; vẫn cho trả theo lịch hiện hành.
- Vụ việc hoặc hold đang mở tạm ngừng tự hủy và áp hạn chế do đơn đó. Các chặn vận hành hiện có của hold vẫn giữ.
- Áp dụng chung cho các mẫu qua mốc `OrderConfirmed`, `EachReceipt`, `FullReceipt`, `FixedDate` và cờ thu trước giao; phần chưa nhận chưa có mốc thì chưa tính quá hạn.
- Migration `20261124074537_AddOrderOverduePaymentPolicy` chỉ thêm hàng đợi `PaymentReminderEmail`, không sửa số dư hoặc áp phạt trong migration.
- Kiểm tra: `OrderOverduePaymentPolicyTests.cs`; kịch bản UI API giả lập `scripts/overdue-payment-policy-browser-smoke.mjs` kiểm tra đề xuất/chấp thuận lịch, trả theo lịch cũ, hoàn cọc và danh sách admin ở VI/EN, desktop/mobile.
- Kết quả 24/11: toàn bộ 621 test đạt ở lượt kiểm tra tổng; sau chỉnh sửa phiếu thu/hoàn chờ xử lý, 234 test giao dịch và tính lịch đạt; lượt cuối 13 test chính sách quá hạn đạt, gồm kiểm tra email không gửi khi phiếu thu đã được xác nhận bởi request khác. FE build/TypeScript đạt; lint các component mới không lỗi; Chrome smoke đạt với API giả lập và không có lỗi JavaScript. Lượt chạy lại Chrome cuối bị automatic approval review từ chối do hết hạn mức duyệt, nên không có kết quả chạy lại sau cùng. Chưa kiểm chứng gửi email thật qua nhà cung cấp.
- Migration đã áp dụng vào database local; kiểm tra EF xác nhận không có thay đổi model chưa được migration bao phủ. Worker kiểm tra mỗi 15 phút khi API đang chạy.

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
