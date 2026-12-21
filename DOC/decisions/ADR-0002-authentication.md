# ADR-0002 — Tài khoản, phiên đăng nhập và phân quyền

Ngày: 09/11/2026. Phạm vi: bước 02, dựa trên đặc tả VYGO §3, §9, §11, §14.

## Quyết định

- Dùng ASP.NET Core Identity để hash mật khẩu, chuẩn hóa email, kiểm tra password policy và lockout. Sau 5 lần đăng nhập sai, khóa 15 phút; lỗi đăng nhập trả thông báo chung.
- Đăng ký công khai nhận `displayName`, `companyName` (bắt buộc), `email`, `password`, `role`. Tên doanh nghiệp được tách riêng họ tên người đại diện, chuẩn hóa khoảng trắng đầu/cuối và dài 2–200 ký tự; cả Buyer và Seller đều phải nhập. Form và API từ chối tên thiếu, null, rỗng hoặc chỉ gồm khoảng trắng với mã `COMPANY_NAME_REQUIRED`. Role chỉ là Buyer hoặc Seller. Mỗi lần đăng ký cấp một vai trò đã chọn; mô hình Identity vẫn hỗ trợ nhiều role cho các nghiệp vụ tương lai.
- Admin chỉ được tạo qua `--bootstrap-admin` ở máy chủ bằng thông tin vận hành cấp tường minh. Không có default Admin/password và không nâng quyền account có sẵn qua lệnh này.
- Đăng ký thành công tạo phiên và đăng nhập ngay. Xác minh email, quên mật khẩu, MFA và màn hình quản lý người dùng nằm ngoài bước 02; không hiển thị nút giả cho các chức năng này.
- JWT access token mặc định 15 phút, xác minh issuer/audience/signature/expiry/algorithm, chứa subject, session ID và role. Mỗi request xác thực kiểm tra phiên còn hoạt động trong SQL và SecurityStamp còn khớp.
- Refresh token ngẫu nhiên 64 byte, lưu cookie HttpOnly + SameSite Strict; chỉ lưu SHA-256 hash trong SQL. Mỗi lần refresh tiêu thụ token cũ và tạo token mới trong transaction, có rowversion chống xử lý trùng.
- Dùng lại token đã tiêu thụ sẽ thu hồi phiên liên quan. Hai refresh đồng thời của cùng token không được cùng thành công; frontend chia sẻ một refresh promise cho các request trong cùng tab. Luồng đa tab cùng refresh đồng thời có thể phải đăng nhập lại theo chính sách phát hiện dùng lại token nghiêm ngặt.
- Phiên mặc định hết hạn sau 30 ngày tính từ lúc đăng nhập. Các lần làm mới token dùng cùng mốc hết hạn. Logout thu hồi phiên hiện tại và xóa cookie; access JWT của phiên đó bị từ chối ngay, không chờ hết 15 phút. Các thiết bị khác giữ phiên riêng.
- Cookie Secure bắt buộc ngoài Development. Dev HTTP/LAN cho phép cookie không Secure để kiểm thử điện thoại; deploy dùng HTTPS và same-origin reverse proxy.
- Các POST auth yêu cầu antiforgery cookie/token với header `X-CSRF-TOKEN`. Rate limit auth theo IP quan sát ở Backend: mặc định 60 request/phút, không tin X-Forwarded-For tự khai. Khi dùng Vite proxy, các thiết bị LAN chia sẻ IP proxy trong hạn mức này.
- Access token chỉ nằm trong bộ nhớ JavaScript, refresh token không được trả trong JSON hoặc lưu trong browser storage. LocalStorage chỉ lưu ngôn ngữ. Mất mạng lúc logout phải cho phép thử lại, không thông báo đã thu hồi phiên khi server chưa xác nhận.
- Khách được xem trang công khai. Khi vào route riêng, `ProtectedRoute` kiểm tra phiên trước khi mount nội dung; nếu chưa đăng nhập thì mở hộp thoại “Vui lòng đăng nhập”, không gọi API nghiệp vụ. Hộp thoại có đăng nhập, tạo tài khoản và quay lại danh sách nhà cung cấp; hỗ trợ bàn phím, Escape, tiếng Việt/Anh và màn hình điện thoại.
- Đường dẫn đích (pathname, query, hash) được truyền trong router state qua cả đăng nhập/đăng ký, chỉ nhận đường dẫn nội bộ hợp lệ và loại bỏ vòng lặp về trang auth. Sau xác thực, quay lại trang đích để người dùng tiếp tục, không tự gửi giao dịch. Quyền truy cập vẫn được kiểm tra ở cả route và API.
- Khi triển khai sản phẩm/PurchaseRequest/RFQ, trang xem sản phẩm vẫn công khai; các nút đặt mua/gửi yêu cầu phải dẫn vào route Buyer được bảo vệ. Hiện chưa có module sản phẩm hoặc gửi giao dịch; không thêm nút mua/RFQ giả chỉ để trình diễn thông báo.
- Dev có thể dùng signing key ngẫu nhiên tạm thời; production phải cấp khóa qua cấu hình bí mật. Không triển khai bên thứ ba/OIDC trong bước này.

## API

| Method | Endpoint | Yêu cầu / Kết quả |
| --- | --- | --- |
| GET | /api/v1/auth/csrf | Lấy request token, đặt antiforgery cookie |
| POST | /api/v1/auth/register | DTO đăng ký; 201 AuthResponse và refresh cookie |
| POST | /api/v1/auth/login | Email/password; 200 AuthResponse và refresh cookie |
| POST | /api/v1/auth/refresh | Refresh cookie + CSRF; 200 AuthResponse và cookie mới |
| POST | /api/v1/auth/logout | CSRF; 204, thu hồi phiên cookie hiện tại |
| GET | /api/v1/auth/me | Bearer; hồ sơ user hiện tại, không lộ credential fields |
| GET | /api/v1/workspaces/buyer | Bearer với role Buyer |
| GET | /api/v1/workspaces/seller | Bearer với role Seller |
| GET | /api/v1/workspaces/admin | Bearer với role Admin |

`AuthResponse`: accessToken, expiresAt, user { id, displayName, companyName, email, roles }. `companyName` được lưu trong `AspNetUsers` và trả lại qua đăng ký, đăng nhập, refresh và `/me`; có thể là `null` với tài khoản cũ hoặc Admin. Đăng ký công khai mới luôn yêu cầu tên doanh nghiệp. Hồ sơ người bán mới điền sẵn tên doanh nghiệp nếu có; hồ sơ đã lưu giữ tên riêng của hồ sơ. Khu vực theo role hiện chứa thông tin tài khoản và trạng thái trống; các module nghiệp vụ phát triển tiếp theo.

Lỗi theo ProblemDetails có `errorCode`, `traceId`, `errors` nếu có: 400 validation/CSRF, 401 credentials/session, 403 role, 409 email trùng, 429 rate limit. Frontend dịch nhãn/lỗi từ mã, không dùng chuỗi lỗi tiếng Anh làm nội dung mặc định.

## Dữ liệu và kiểm thử

Migration `AddAuthenticationSessions` thêm AuthSessions, RefreshTokens và seed ba role, không tạo user. Integration tests chạy trên SQL Server với database ngẫu nhiên riêng, kiểm tra transaction, authorization, token rotation/replay, logout, expiry, CSRF, rate limit và provisioning Admin.

Migration `AddUserCompanyName` thêm `AspNetUsers.CompanyName nvarchar(200) NULL`, không thay đổi họ tên hoặc hồ sơ nhà cung cấp đã có. Tên doanh nghiệp vẫn là thông tin tự khai; nhập tên khi đăng ký không tự tạo hồ sơ công khai hoặc cấp xác minh.

Khi bổ sung đổi mật khẩu/quyền sau này, phải cập nhật SecurityStamp hoặc thu hồi các phiên liên quan. Cleanup các phiên/token hết hạn sẽ được đưa vào background jobs; chưa có job tự dọn trong bước 02.

Tham chiếu: [Microsoft JWT bearer authentication](https://learn.microsoft.com/aspnet/core/security/authentication/configure-jwt-bearer-authentication), [Microsoft antiforgery](https://learn.microsoft.com/aspnet/core/security/anti-request-forgery).
