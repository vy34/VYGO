# ADR-0011 — L3 có thời hạn và matching theo mức phù hợp

Ngày: 26/11/2026. Chủ dự án đồng ý triển khai phương án sau khi đối chiếu mô hình xác minh của Alibaba, Made-in-China và Global Sources.

> Cập nhật cùng ngày: [ADR-0012](ADR-0012-l3-single-admin.md) cho phép một Admin có đủ hai quyền thực hiện thẩm định rồi phê duyệt, giữ hai bước và MFA.

## Quyết định

- Một doanh nghiệp có một huy hiệu tổng hợp **L3 · Đã xác minh giao dịch** khi còn ít nhất một phạm vi hợp lệ. Mỗi phạm vi là một nhóm hàng chuẩn + quốc gia được người thẩm định xác nhận, có thời hạn riêng.
- Giữ nhiều grant độc lập của ADR-0010. Gia hạn thay phạm vi tương ứng; hết hạn/thu hồi một phạm vi không làm mất các phạm vi độc lập. L1/L2 của cùng chủ thể vẫn bắt buộc.
- Hồ sơ mới được cấp tối đa 12 tháng từ khi duyệt, đồng thời bị chặn bởi hiệu lực căn cứ L1/L2. `L3:GrantMonths` cho phép giảm thời gian nhưng không vượt 12. Grant và snapshot lịch sử không bị sửa để áp quy tắc mới.
- Hết hạn là kết thúc hiệu lực xác minh hiện hành, không xóa dữ kiện giao dịch lịch sử. Báo cáo công khai tách các phạm vi đang hiệu lực khỏi lịch sử hết hiệu lực/thay thế/thu hồi; chỉ dùng kết luận đã duyệt, không công khai chứng từ hay đối tác tham chiếu.
- Nhắc gia hạn trong thông báo VYGO tại hai giai đoạn còn 60 và 30 ngày. Nếu hệ thống chạy muộn, gửi giai đoạn hiện tại, không dồn các mốc cũ. Sự kiện append-only chống gửi lặp dù thông báo được dọn sau retention. Mở thông báo dẫn đến tab L3 của Seller.

## Matching

- `verificationLevel` tiếp tục là cấp xác minh tối thiểu của Seller; chọn L3 yêu cầu Seller có L3 hiện hành nhưng không tự bắt buộc phạm vi khớp.
- Trường Buyer mới `requireVerifiedL3Scope`, mặc định false với cả hồ sơ cũ. Khi true, cần grant còn hiệu lực khớp nhóm hàng + điểm đến. Buyer vẫn có thể giữ cấp tối thiểu 0–2 và bật điều kiện phạm vi L3 riêng.
- Thứ tự ưu tiên: L3 khớp nhóm hàng + điểm đến → L3 cùng nhóm hàng tại thị trường khác → cấp xác minh → ưu tiên Member trong nhóm tương đương → điểm so sánh bổ sung.
- Cùng nhóm hàng nhưng khác quốc gia vẫn có thể được gợi ý khi không lọc chặt, với lý do và cảnh báo rõ ràng. L3 khác nhóm hàng không nhận ưu tiên phạm vi cho nhu cầu hiện tại.
- Quốc gia cụ thể chỉ khớp chính quốc gia đó. Buyer chọn vùng EU chấp nhận một phạm vi có quốc gia thuộc EU; không đổi phạm vi cấp Đức thành xác nhận toàn EU. Không có điểm đến thì dùng quốc gia Buyer. Địa danh tự do chưa ánh xạ được không được suy đoán là phù hợp.
- Lựa chọn mặc định lưu trong onboarding. Checkbox tại trang Matching là ghi đè cho lần tìm hiện tại qua query `requireVerifiedL3Scope=true|false`; việc lọc diễn ra ở server trước giới hạn số kết quả.
- Policy trả về matching: `2026-11-26-l3-scope-preference`.

## Triển khai và vận hành

Không cần migration. Dùng VerificationCase/L3Application cho từng phạm vi, L3Events cho mốc nhắc gia hạn và MarketplaceNotice cho thông báo trong ứng dụng. Không gửi email.

`L3:ExpiryWorkerEnabled=true` cho phép worker kiểm tra hết hạn và nhắc gia hạn mỗi 10 phút. Khi worker tắt, đọc dữ liệu vẫn kiểm tra hiệu lực; Seller mở danh sách L3 cũng kiểm tra nhắc gia hạn cho tài khoản của mình. Nhắc nền cho Seller không truy cập cần bật worker ở môi trường triển khai.

Giữ một application đang xử lý mỗi Seller. Mỗi hồ sơ xét một phạm vi; gửi nhiều phạm vi trong cùng đợt chưa nằm trong thay đổi này.

Giữ điều kiện policy, kho bằng chứng production, scanner và hai người duyệt/MFA. Không tự bật `PolicyApproved`, thay quyền Admin hay cấp L3 thật khi lập trình. Khởi động lại backend để nạp contract/service mới.

## Nguồn tham khảo

- [Alibaba Verified Suppliers](https://activity.alibaba.com/page/verifiedsuppliers.html): huy hiệu nhà cung cấp đi cùng báo cáo đánh giá năng lực.
- [Made-in-China Audited Suppliers](https://www.made-in-china.com/audited-suppliers/for-buyers/): kiểm tra tại chỗ và báo cáo công khai.
- [Global Sources Supplier Verification Summary](https://www.globalsources.com/corporate/en/source/): phân biệt nội dung xác minh doanh nghiệp, nhà sản xuất và gặp trực tiếp.

Đây là chính sách sản phẩm VYGO được lựa chọn, không phải tuyên bố các nền tảng tham khảo dùng cùng quy tắc thời hạn hoặc nhóm hàng + quốc gia.
