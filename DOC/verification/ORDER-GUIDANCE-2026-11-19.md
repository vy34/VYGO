# Hướng dẫn xử lý giao dịch — 19/11/2026

## Hành vi

- API chi tiết và danh sách đơn trả `guidance`: bước hiện tại, các việc cần xử lý, bên phụ trách, chứng từ đích và điều kiện chặn hoàn tất. API flow trả cùng cấu trúc.
- Danh sách hiển thị việc tiếp theo; chi tiết hiển thị các việc song song, số lượng còn thiếu theo mặt hàng, số tiền chưa đối soát, chứng từ đang chờ, phương án khiếu nại và nghĩa vụ hoa hồng.
- Quyền thao tác lấy từ backend. Có thể ghi nhận thanh toán trước khi giao đủ. Khi đã có chứng từ đang chờ, hướng dẫn mở chứng từ đó; không đề xuất tạo thêm phiếu cùng việc.
- Hoàn tiền thu dư dẫn đến tạo phiếu từ khoản thanh toán nguồn. Nếu đã có phiếu hoàn tiền đang chờ, tiếp tục trên phiếu hiện có.
- Xác nhận hoàn tất theo đúng tập chứng từ; đã xác nhận thì hiển thị bên còn lại cần xử lý. Đơn hoàn tất hoặc ngừng xử lý không còn hành động tiếp theo.
- `paymentSource = UserRecorded` cho chứng từ thanh toán hiện có, kể cả khoản Seller đã xác nhận nhận tiền. UI ghi rõ nguồn người dùng và xác nhận thủ công; không suy ra ngân hàng đã xác nhận từ minh chứng, QR hoặc mã tham chiếu. Đợt này không bổ sung kết nối cổng thanh toán.
- Không đổi điều kiện nghiệp vụ, cách tính công nợ hoặc schema database. Đã bỏ bộ suy luận thứ tự bước riêng ở frontend.

## Kiểm chứng

- Backend: `dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj -c Release --no-restore --filter "FullyQualifiedName~SalesWorkflowTests" --verbosity quiet` — 146 đạt, 0 lỗi. Chạy Release vì API Debug đang được sử dụng.
- Các ca mới trong `SalesOrderGuidanceTests.cs`: công việc song song và nhất quán list/detail, giao từng phần, minh chứng chờ Seller, nguồn thủ công sau xác nhận, xác nhận hoàn tất hai bên, khiếu nại, hoa hồng và nguồn hoàn tiền.
- Frontend: typecheck, production build đạt; lint exit 0, còn các warning React/hooks của codebase; build còn cảnh báo bundle lớn.
- `node scripts/order-workflow-check.mjs`: kiểm tra trình bày hướng dẫn từ API và bản địa hóa.
- `node scripts/order-guidance-browser-smoke.mjs`: API giả lập, Buyer/Seller, danh sách/chi tiết, mở minh chứng, nguồn thanh toán thủ công, lý do chặn, Việt/Anh, 320/375/768/1440px, không lỗi JavaScript. Có kiểm tra nút thao tác trên điện thoại không bị phần thông tin sticky che khuất.
- Ảnh kiểm chứng: `.local/order-guidance-en-*.png`, `.local/order-guidance-vi-320.png`.

## Chạy thử

Khởi động lại API để nạp code backend mới; không cần migration. Mở đơn ở giao diện Buyer/Seller để xem khối hướng dẫn phía trên thông tin đơn. Browser smoke chỉ dùng dữ liệu giả lập; backend integration tests dùng môi trường kiểm thử riêng.
