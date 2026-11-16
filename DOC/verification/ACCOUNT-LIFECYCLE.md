# Vòng đời tài khoản

## Luồng sử dụng

- Đăng ký/đăng nhập tạo phiên và tiếp tục onboarding/workspace bình thường; không tự chuyển sang xác minh hoặc gửi email. Người dùng mở **Xác minh email** trong phần bảo mật tài khoản rồi bấm **Gửi email hướng dẫn** để yêu cầu thư. Mở trang xác minh cũng không tự gửi.
- Mặc định `Auth:RequireConfirmedEmail=false`: tài khoản chưa xác minh vẫn sử dụng bình thường. Chỉ khi quản trị chủ động bật `true`, backend mới trả `403 EMAIL_NOT_CONFIRMED` khi phiên chưa xác minh gọi API ngoài `/api/v1/auth`, và frontend chặn onboarding/workspace. Trạng thái xác minh được đọc từ database trên mỗi lần kiểm tra JWT nên phiên hiện có được mở quyền ngay sau khi xác minh thành công. Dù bật chế độ bắt buộc, gửi thư vẫn cần thao tác chủ động của người dùng.
- Email có liên kết `/verify-email#email=...&token=...`. Mở liên kết chỉ hiển thị form; người dùng nhấn xác minh mới gọi POST. Nếu đang đăng nhập cùng tài khoản, frontend làm mới phiên để cập nhật trạng thái và cho phép tiếp tục onboarding/workspace.
- Trang đăng nhập có liên kết **Quên mật khẩu?** tới `/forgot-password`. Email đặt lại dẫn tới `/reset-password#email=...&token=...`; người dùng nhập mật khẩu mới và nhập lại để xác nhận. Mật khẩu dùng cùng chính sách Identity với đăng ký: 10–128 ký tự, chữ hoa/thường, số và ký tự đặc biệt.
- Đặt lại thành công cập nhật security stamp, xóa trạng thái khóa do đăng nhập sai và thu hồi tất cả phiên trong cùng transaction. Access token và refresh token cũ đều bị từ chối. Token đặt lại đã dùng không dùng lại được. Người dùng phải đăng nhập bằng mật khẩu mới; không tự cấp phiên mới.
- Mục **Bảo mật & phiên đăng nhập** trong tài khoản Buyer/Seller/Admin hiển thị ngày đăng nhập, ngày hết hạn và phiên hiện tại. Có xác nhận trước khi đăng xuất từng phiên hoặc tất cả phiên. Chỉ truy vấn/thu hồi phiên thuộc tài khoản JWT; ID của người khác không làm thay đổi phiên của họ. Thu hồi phiên hiện tại cũng xóa trạng thái đăng nhập trong frontend.
- Giao diện hỗ trợ Việt/Anh và màn hình nhỏ. Danh sách phiên hiện chưa thu thập tên thiết bị, user agent hoặc địa chỉ IP.

## Token và gửi email

- Dùng token provider ASP.NET Core Identity/Data Protection với thời hạn 1 giờ và mục đích riêng cho xác minh/đặt lại; không lưu token thô vào database. Token đặt lại bị vô hiệu hóa bởi security stamp sau khi dùng. Xác minh lặp lại bằng token còn hợp lệ có tính idempotent.
- Token nằm trong fragment để không đi vào HTTP access log/referrer. Frontend giữ token trong bộ nhớ và xóa fragment khỏi URL sau khi đọc; tải lại trang sau đó cần mở lại email hoặc yêu cầu liên kết mới.
- POST quên mật khẩu/gửi lại xác minh luôn trả cùng HTTP 202 và nội dung `ACCOUNT_EMAIL_REQUESTED` cho tài khoản không tồn tại, không cần gửi hoặc provider không khả dụng. Không trả email/token ra API. Lỗi gửi được ghi cảnh báo vận hành không kèm địa chỉ, token hoặc response body của provider. Phản hồi này không xác nhận thư đã tới inbox.
- Adapter gửi qua Resend, không tự retry HTTP. Có giới hạn auth theo IP sẵn có và cooldown 1 phút theo email/mục đích trong memory của mỗi API instance. Cooldown không dùng chung giữa nhiều instance; cần hạn mức tại provider/gateway khi mở rộng hệ thống. Yêu cầu bị lỗi gửi cũng giữ cooldown tới hết phút.
- Chưa triển khai outbox gửi thư tài khoản. Tạo tài khoản không gửi thư. Frontend/API client chỉ gọi `resend-verification` khi người dùng chủ động yêu cầu; nếu gửi không thành công, người dùng có thể yêu cầu lại sau khi quản trị sửa cấu hình.

## Cấu hình triển khai

Không cần migration mới: dùng `AspNetUsers.EmailConfirmed`, security stamp và các bảng phiên hiện có. Khởi động lại backend để nạp thay đổi; server local đang chạy không bị dừng trong quá trình triển khai mã.

Thiết lập bằng environment/user-secrets, không commit API key:

| Biến | Giá trị |
| --- | --- |
| `AccountEmail__ApiKey` | API key Resend có quyền gửi. Nếu trống, dùng `ProductEmail:ApiKey` hiện có. |
| `AccountEmail__From` | Địa chỉ gửi trên tên miền đã xác minh, ví dụ `VYGO <accounts@example.com>`. |
| `AccountEmail__WebsiteUrl` | URL frontend công khai HTTPS, không query/fragment. Development cho phép HTTP loopback, ví dụ `http://localhost:5174`. |
| `Auth__RequireConfirmedEmail` | Mặc định `false`; chỉ bật `true` nếu có yêu cầu bắt buộc xác minh rõ ràng. Development đã đặt `false` để tài khoản hiện tại không bị chặn. |

Tài khoản cũ có `EmailConfirmed=false` vẫn truy cập bình thường theo cấu hình mặc định. Nếu quản trị bật chế độ bắt buộc, tài khoản cũ cũng cần xác minh; không tự xác nhận thay người dùng. Cần cấu hình email trước khi bật chế độ này. Nếu thiếu cấu hình, yêu cầu gửi vẫn trả thông báo chung và backend ghi cảnh báo, không gửi thư. Email tài khoản độc lập với `ProductEmail:Enabled`, không cần bật worker bản tin.

Development đã cấu hình `AccountEmail:From=VYGO <onboarding@resend.dev>` và `AccountEmail:WebsiteUrl=http://localhost:5174`, dùng API key `ProductEmail:ApiKey` trong user-secrets hiện có. Đây là sender thử; để gửi tới email bất kỳ cần thay bằng địa chỉ thuộc tên miền đã xác minh với Resend. Không ghi API key vào appsettings. Cấu hình JSON được reload khi backend chạy bằng cấu hình host mặc định; yêu cầu gửi bị thiếu cấu hình trước đó cần người dùng bấm lại, hệ thống không tự gửi bù.

Production nhiều instance phải lưu và chia sẻ Data Protection key ring ổn định cùng application name để liên kết vẫn sử dụng được khi đổi instance/khởi động lại. Khóa JWT và kết nối database tiếp tục dùng cấu hình xác thực hiện tại.

## API mới

| Phương thức | Đường dẫn dưới `/api/v1/auth` | Quyền |
| --- | --- | --- |
| POST | `/resend-verification` | Anonymous + CSRF; body `{email}` |
| POST | `/verify-email` | Anonymous + CSRF; body `{email, token}` |
| POST | `/forgot-password` | Anonymous + CSRF; body `{email}` |
| POST | `/reset-password` | Anonymous + CSRF; body `{email, token, password}` |
| GET | `/sessions` | JWT của tài khoản |
| DELETE | `/sessions/{id}` | JWT + CSRF; phiên thuộc tài khoản |
| DELETE | `/sessions` | JWT + CSRF; tất cả phiên của tài khoản, gồm phiên hiện tại |

Các endpoint dùng chính sách rate limit auth hiện có. `AuthUserResponse` bổ sung `emailConfirmed` và `emailVerificationRequired`.

## Kiểm chứng

- Backend build thành công, 0 warning/error. Dùng output riêng `.local/account-lifecycle-tests/` vì server đang chạy giữ khóa DLL trong thư mục build mặc định.
- Các ca `AuthenticationTests`, `AccountLifecycleTests`, `AccountEmailSenderTests` kiểm tra cấu hình mặc định không chặn tài khoản và không gửi thư sau đăng ký/đăng nhập; chế độ bắt buộc xác minh được bật riêng trong ca tương ứng. Có kiểm tra token sai tài khoản/mục đích/hết hạn/tái sử dụng, mật khẩu yếu, thu hồi access/refresh của hai thiết bị, ownership phiên, gửi email ẩn sự tồn tại tài khoản, CSRF, nội dung/link email, cooldown và lỗi provider/cấu hình.
- `npm run build` đạt. Toàn bộ lint không có error; repo còn các warning hiện có. Hai component UI mới không có warning trong kiểm tra lint riêng. Vite còn cảnh báo kích thước bundle lớn.
- `scripts/account-lifecycle-browser-smoke.mjs` dùng API giả lập và Chrome local: quên mật khẩu, xác minh bằng thao tác chủ động, xóa fragment, nhập lại mật khẩu sai, lỗi token/thử lại, thu hồi phiên riêng/tất cả, chặn tài khoản chưa xác minh và tự điền email sau bootstrap; giao diện Việt/Anh ở 1440/390/320px không tràn ngang. Ảnh tại `.local/account-{forgot-password,verify-email,reset-password}-{vi,en}-{1440,390,320}.png`.
- Chưa gửi email thật hoặc xác nhận inbox. Chưa thay cấu hình bí mật và chưa restart backend đang chạy.

Lệnh chạy lại:

```powershell
dotnet build VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-restore -m:1 -p:OutputPath=E:/VYGO/.local/account-lifecycle-tests/ -p:UseAppHost=false -p:UseSharedCompilation=false
dotnet test VYGO_BE/VYGO.Tests/VYGO.Tests.csproj --no-build --no-restore -p:OutputPath=E:/VYGO/.local/account-lifecycle-tests/ --filter 'FullyQualifiedName~AccountLifecycleTests|FullyQualifiedName~AccountEmailSenderTests|FullyQualifiedName~AuthenticationTests'
# Frontend đang chạy ở cổng 5186, hoặc đặt VYGO_UI_ORIGIN trước khi chạy:
node scripts/account-lifecycle-browser-smoke.mjs
```
