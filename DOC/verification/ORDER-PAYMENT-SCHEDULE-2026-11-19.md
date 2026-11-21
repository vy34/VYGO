# Lịch thanh toán, trả trước và quá hạn — 19/11/2026

## Hành vi đã triển khai

- Báo giá, hợp đồng và đơn có lịch thanh toán có cấu trúc. Giao diện gửi mới yêu cầu chọn lịch; có mẫu trả trước 100%, trả khi nhận từng đợt, 30 ngày sau từng lần nhận, 30 ngày sau nhận đủ, cọc 30% còn lại trước giao và chia đợt 30/40/phần còn lại.
- Mỗi đợt có tên, tỷ lệ hoặc số tiền, mốc tính hạn, số ngày hoặc ngày cố định và điều kiện phải nhận đủ trước giao. Đợt cuối nhận phần còn lại, kể cả chênh lệch làm tròn. Backend kiểm tra tổng tiền, độ chính xác nguyên tệ, mốc ngày và múi giờ.
- Mốc hỗ trợ: chốt đơn, nhận đủ hàng, từng lần nhận hàng, ngày cố định. Tính ngày lịch; hết hạn cuối ngày theo múi giờ đã thỏa thuận, mặc định Việt Nam UTC+7. Chưa xảy ra mốc thì chưa gán ngày đến hạn.
- Đơn người mua đặt kế thừa lịch báo giá từ server; người mua không thể thay lịch bằng sửa payload. Lịch có hiệu lực khi người bán xác nhận đơn hoặc người mua chấp thuận điều kiện người bán gửi.
- Người mua xác nhận đã nhận hàng ngay trên đợt giao, khai ngày thực nhận. Xác nhận này ghi nhận số lượng nhận của đợt, không thay thế việc xử lý vấn đề chất lượng qua khiếu nại. Có nhắc xử lý đợt giao chưa được xác nhận nhận hàng.
- Tiền trả trước/cọc trong lịch được khấu trừ vào tiền hàng. Khoản thu và phân bổ là hai việc riêng; phân bổ không sinh thêm tiền. Lịch này không dùng cho khoản bảo đảm giữ riêng.
- Người mua khai báo chuyển tiền kèm minh chứng; người bán xác nhận thực nhận hoặc yêu cầu đối soát lại có lý do. Khoản chờ đối soát không giảm nghĩa vụ còn thiếu.
- Chủ/người có quyền duyệt bên bán có thể ghi nhận thực nhận không cần chờ khai báo người mua; phải có tham chiếu, nguồn xác nhận và minh chứng đính kèm chia sẻ với đối tác. Phiếu cọc, thanh toán và hoàn tiền đều bắt buộc có minh chứng khi gửi/xác nhận, được kiểm tra ở cả giao diện và API. Khi thiếu, giao diện mở tab Minh chứng thanh toán, hiển thị thông báo yêu cầu; sau khi đóng thông báo, focus vào nút Thêm tệp. Tệp nội bộ không thay thế minh chứng chia sẻ. Người mua có thể bổ sung minh chứng vào chính khoản thực nhận mà không tạo thêm khoản thu.
- Lưu ngày chuyển/nhận tiền riêng ngày thao tác hệ thống. Người bán có thể xác nhận ngày thực nhận khi duyệt khoản thu; không cho ngày tương lai.
- Một lần chuyển tiền có thể phân bổ nhiều đợt; nhiều lần chuyển có thể cùng thanh toán một đợt. Lần lập phiếu từ dòng lịch ưu tiên dòng đó; phần chưa chỉ định tự phân bổ theo hạn, cuối cùng tới khoản chưa phát sinh hạn. Bảng đợt truy được khoản thu nguồn. Phần phân bổ vượt nghĩa vụ do điều chỉnh được chuyển sang các nghĩa vụ còn lại.
- Giảm nghĩa vụ vì trả hàng/đóng phần còn lại dùng cách tính tiền theo đơn hiện có; phần giảm trừ vào các đợt cuối trước. Hoàn tiền đối ứng khoản thu nguồn; tính lại từ cả nghĩa vụ và thực thu sau hoàn, không mở lại nợ chỉ từ con số hoàn.
- Tiến độ & đối soát đưa lịch lên đầu: đến hạn chưa tất toán (gồm quá hạn), phần quá hạn, hạn kế tiếp, khoản còn thiếu trước giao và chi tiết từng đợt. Danh sách đơn có nhãn quá hạn/hạn tiếp theo, độc lập trạng thái giao hàng.
- Gia hạn/đổi lịch cần đề xuất và bên còn lại chấp thuận. Trong lúc chờ vẫn dùng lịch cũ. Có từ chối/rút đề xuất; lưu từng đợt trước thay đổi, từng đợt đề xuất, lý do, người thực hiện và thời gian. Các lệnh có kiểm tra quyền, phiên bản và khóa idempotency.
- Chặn xác nhận giao khi thiếu khoản bắt buộc trước giao. Chủ/người duyệt bên bán được cho phép ngoại lệ có lý do; quyết định được chia sẻ, giữ nguyên công nợ và chỉ có hiệu lực cho phiên bản lịch hiện tại.
- Nhắc trong sàn tự chạy mỗi 15 phút, không phụ thuộc người dùng mở trang. Nhắc trước hạn trong cửa sổ 3 ngày, ngày đến hạn, sau hạn theo tuần; lưu khóa chống gửi trùng qua lần khởi động/multiple instances. Khoản đã khai báo chờ đối soát nhắc người bán, chỉ nhắc người mua phần chưa khai báo. Nhắc thủ công tối đa một lần/đơn/24 giờ. Đợt giao chưa xác nhận nhận hàng được nhắc từ ngày kế tiếp, theo tuần.
- Đơn có lịch cần nhận đủ phần hàng còn thực hiện và xử lý xong đề xuất lịch đang chờ trước khi hoàn tất. Việc hoàn tất Buyer–Seller độc lập phí Seller–VYGO; phí vẫn giữ đầy đủ phát sinh, minh chứng, thu phí và số dư riêng.
- Bản in báo giá/đơn/hợp đồng có lịch và múi giờ. Bản in thanh toán có ngày chuyển/nhận tiền. Nhật ký dịch các đợt lịch sang nội dung đọc được, không hiển thị JSON hoặc dấu vân tay kỹ thuật.

## Tương thích dữ liệu

Migration `20261119091817_AddOrderPaymentSchedules` chỉ thêm sáu cột trên `SalesDocument` và bảng `PaymentScheduleReminder`; không gán ngày hoặc lịch cho đơn cũ, không sửa các khoản thu/cọc/hoàn.

Đơn cũ hoặc client cũ chỉ có điều kiện dạng văn bản được giữ tương thích và báo **chưa xác định hạn**. Không suy ra ngày từ chuỗi “30 ngày”, không lấy hạn xác nhận điều kiện làm hạn trả tiền. Hai bên dùng **Đề nghị bổ sung lịch** rồi chấp thuận để bắt đầu theo dõi hạn có căn cứ. Lịch mới có thể dùng ngày cố định khi bổ sung cho giao dịch lịch sử.

Mốc hóa đơn, nghiệm thu, ngày làm việc và khoản bảo đảm giữ riêng chưa là mốc tự động của lịch này; dùng ngày cố định đã được hai bên chấp thuận nếu cần. Tiền hàng vẫn được người dùng ghi nhận/xác nhận thủ công; không suy ra xác nhận ngân hàng từ ảnh hoặc mã tham chiếu.

## Dùng thử

1. Người bán mở báo giá → **Lịch thanh toán** → chọn mẫu, sửa các đợt rồi gửi. Người mua đặt từ báo giá; người bán xác nhận đơn.
2. Mở đơn → **Tiến độ & đối soát**. Dùng **Khai báo thanh toán** ở phía mua hoặc **Ghi nhận thực nhận** ở phía bán; có thể bắt đầu từ từng dòng lịch để ưu tiên phân bổ đúng đợt.
3. Với đơn cần cọc trước giao, xác nhận đủ khoản thu trước khi xác nhận giao. Nếu chưa đủ, server trả `PAYMENT_REQUIRED_BEFORE_DELIVERY`; ngoại lệ cần người có quyền ghi lý do trên lịch.
4. Người mua mở đợt giao → **Xác nhận đã nhận hàng**, kiểm tra số lượng/ngày thực nhận. Các khoản theo lần nhận/nhận đủ sẽ có ngày đến hạn.
5. Khi cần đổi hạn, dùng **Đề nghị đổi lịch / Gia hạn**; đăng nhập bên còn lại để chấp thuận hoặc từ chối. Lịch cũ vẫn áp dụng trước lúc chấp thuận.
6. Khi hàng, tiền và ngoại lệ đã xử lý, hai bên xác nhận hoàn tất. Kiểm tra hoa hồng riêng trong tab **Hoa hồng VYGO**.

## API và nơi triển khai

- `SaveSalesRequest.paymentScheduleTerms`: múi giờ và các đợt (`id`, `label`, `amountType`, `value`, `trigger`, `days`, `dueOn`, `requiredBeforeDelivery`). Client giữ ID ổn định của đợt qua sửa/gia hạn.
- `SalesDocumentResponse.paymentSchedule`: lịch tính từ backend, quyền đề xuất/duyệt và chỉ tiêu hạn dùng chung cho danh sách/chi tiết hai bên.
- `POST /api/v1/sales/documents/{id}/payment-schedule`: `Propose`, `Accept`, `Reject`, `Withdraw`, `Remind`, `OverrideDelivery`; yêu cầu khóa gửi, phiên bản và lý do.
- Thanh toán có `paymentDate` và `paymentApplications[]` theo khóa đợt từ API.
- Action `AcknowledgeDelivery` dùng `occurredOn`; `Confirm` khoản tiền cũng nhận ngày thực nhận qua trường này. Action `ReturnPayment` trả khai báo về người mua sửa/đối soát lại.
- Backend: `PaymentScheduleCalculator.cs`, `SalesPaymentSchedule.cs`, `PaymentScheduleReminderWorker.cs`.
- Frontend: `PaymentScheduleEditor.tsx`, `OrderPaymentSchedule.tsx`, `model/paymentSchedule.ts`, `printing/printPaymentSchedule.ts`.

## Kiểm chứng

- Backend: **168 đạt, 0 lỗi, 0 bỏ qua**. Bộ lọc `SalesWorkflowTests|PaymentScheduleCalculatorTests|SalesMigrationTests|InvoiceRetirementTests`; kiểm thử tích hợp dùng SQL database riêng của fixture.
- Các ca mới: ranh giới cuối ngày UTC+7; không suy diễn dữ liệu cũ; quá hạn chỉ phần thiếu; minh chứng chờ không giảm nợ; từng lần nhận và nhận đủ; làm tròn; tiền cọc/hoàn/giảm nghĩa vụ; truy nguồn phân bổ; kế thừa lịch từ báo giá và chặn payload thay lịch; tự duyệt bị chặn; retry/phiên bản; giao khi thiếu cọc và ngoại lệ; tham chiếu trùng; ngày tương lai; bổ sung minh chứng vào khoản thực nhận; từ chối/rút đề xuất; gửi trả minh chứng để đối soát; nhắc chống trùng và nhắc đúng bên.
- Frontend: production build/typecheck đạt; lint exit 0, còn cảnh báo React/hooks có sẵn; bundle còn cảnh báo kích thước.
- `node scripts/payment-schedule-browser-smoke.mjs`: API giả lập, Buyer/Seller, gửi báo giá kèm lịch, đề xuất/chấp thuận, dữ liệu cũ, thực nhận kèm minh chứng, phân bổ, xác nhận nhận hàng, mẫu, Việt/Anh; 320/375/768/1440px không tràn trang/dialog, không exception JavaScript. Kiểm tra chặn cả ba loại phiếu tiền ở cả hai vai trò khi thiếu minh chứng, chuyển tab/focus sau thông báo, gửi lại và xóa tệp đã chọn. Ảnh: `.local/payment-schedule-*.png`.
- `node scripts/order-workflow-check.mjs`: đạt.
- EF `has-pending-model-changes`: không có thay đổi model chưa được migration bao phủ.
- Migration đã áp dụng vào database cấu hình cục bộ; API Release bản mới chạy `http://localhost:5278`. Không phát hành lên hosting.

## Tài liệu thị trường đã đối chiếu

- [Odoo — Payment terms and installment plans](https://www.odoo.com/documentation/19.0/applications/finance/accounting/customer_invoices/payment_terms.html)
- [Odoo — Down payments](https://www.odoo.com/documentation/19.0/applications/sales/sales/invoicing/down_payment.html)
- [Odoo — Follow-up on invoices](https://www.odoo.com/documentation/19.0/applications/finance/accounting/payments/follow_up.html)
- [SAP — Terms of Payment customizing](https://help.sap.com/docs/SUPPORT_CONTENT/fiaccounting/3361878662.html)
- [Zoho Books — Apply retainers and refunds](https://www.zoho.com/us/books/help/retainer-invoice/functions.html)
- [MISA — Các chức năng phân hệ bán hàng](https://helpact.misa.vn/kb/giai-thich-y-nghia-va-cac-chuc-nang-co-trong-phan-he-ban-hang/)
