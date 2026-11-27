# ADR-0012 — Một Admin thẩm định và phê duyệt L3

Ngày: 26/11/2026. Chủ dự án xác nhận VYGO hiện chỉ có một Admin và đồng ý thay quy trình bắt buộc hai người.

## Quyết định

- Admin có cả `permission=l3.review` và `permission=l3.approve` được thực hiện hai bước trên cùng hồ sơ: nhận/thẩm định → chờ phê duyệt → quyết định cấp L3 và thời hạn.
- Không còn điều kiện người phê duyệt khác người thẩm định. Không tự động duyệt ngay khi hoàn tất thẩm định.
- Mỗi bước vẫn kiểm tra quyền hiện hành từ DB và MFA gần đây. Không tự cấp quyền L3 cho mọi Admin, không nâng Seller/Buyer thành Admin.
- Giữ cấm xử lý hồ sơ của chính mình, bắt buộc bằng chứng sạch, đối chiếu đối tác qua nguồn độc lập, L1/L2 còn hiệu lực, policy, kho production khi cấp thật, RowVersion, request key và lịch sử quyết định.
- Báo cáo công khai dùng `AdminTradeReview` khi cùng một người thực hiện hai bước. Kết quả lịch sử do hai người thực hiện giữ phương thức `TwoPersonReview`; không sửa lịch sử để đổi phương thức.
- Trạng thái UI là **Chờ phê duyệt**, bỏ mô tả bắt buộc người thứ hai. Hướng dẫn PDF VI/EN được cập nhật.

Đây là lựa chọn phù hợp với đội vận hành một Admin; quy trình không còn kiểm tra chéo bắt buộc bởi người thứ hai.

## Cấp quyền

Lệnh hiện có nhận thêm `Permission=both` để cấp cả hai quyền, chạy lặp không tạo claim trùng. Thu hồi dùng `Revoke=true`.

```powershell
dotnet run --no-build --configuration L3 --project VYGO_BE/VYGO_BE --no-launch-profile -- --grant-l3-permission --environment Development --L3Provision:Permission=both --L3Provision:SingleAdmin=true
```

`SingleAdmin=true` chỉ thực hiện nếu DB có đúng một tài khoản Admin. Nếu có nhiều Admin, lệnh dừng trước khi thay đổi; người vận hành phải chỉ định `L3Provision:Email` thay cho `SingleAdmin`. Không tạo tài khoản mới và không mở server.

Khởi động lại backend để nạp code mới. Admin thiết lập/xác thực Authenticator từ tab L3. Không cần migration. Thay đổi này không tự mở tiếp nhận hồ sơ (`PolicyApproved`), không cấu hình scanner hoặc Azure và không cấp L3 thật.
