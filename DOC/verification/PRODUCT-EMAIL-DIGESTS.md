# Email giới thiệu nông sản mới

## Luồng sử dụng

- Buyer có nhu cầu phù hợp và đã đồng ý nhận email được gửi tự động. Ứng dụng đã bỏ chức năng bật/tắt bản tin. Email mặc định gửi tới địa chỉ đăng nhập của Buyer. Buyer có thể xác minh địa chỉ khác trong mục “Email nhận bản tin” ở trang tài khoản. Liên kết hủy nhận được giữ theo [chính sách Resend](https://resend.com/legal/acceptable-use).
- Trường “Email liên hệ” trong onboarding dành cho trao đổi mua hàng và báo giá. Địa chỉ nhận bản tin được quản lý riêng.
- Việc hoàn tất hồ sơ Buyer bổ sung ngành hàng từ hồ sơ vào tiêu chí đối chiếu. Tùy chọn tắt nhận email đã lưu được giữ lại khi Buyer sửa hồ sơ, kể cả khi trình duyệt gửi dữ liệu checkbox cũ.
- Ngành hàng phù hợp gồm ngành hàng trong onboarding Buyer đã hoàn tất, ngành hàng của sản phẩm catalog trong yêu cầu báo giá đã gửi và ngành hàng được lưu trên dòng đơn mua đã hoàn tất có số lượng thực nhận dương. Bỏ qua yêu cầu báo giá nháp hoặc đã hủy, báo giá của Seller, đơn chưa hoàn tất và đơn đã mở lại. Yêu cầu chỉ nhập tên hàng không tạo tín hiệu nếu thiếu liên kết sản phẩm catalog.
- Khi hoàn tất đơn hàng, `SalesLine.PurchasedCategoryCode` lưu lại ngành hàng của sản phẩm tại thời điểm đó. Thay đổi sản phẩm sau này không viết lại ngành hàng đã mua.
- Lần đầu Seller công khai sản phẩm, marker `Product.FirstPublishedAt` và các dòng hàng đợi cho Buyer phù hợp được ghi trong cùng lần `SaveChanges`. Hàng đợi chỉ nhận Buyer còn đồng ý nhận email, có tài khoản hoạt động, có địa chỉ nhận ổn định và khác với Seller. Sửa, ẩn rồi công khai lại không gửi lại.
- Backend đánh thức worker ngay sau khi lưu lần công khai đầu tiên của sản phẩm. Worker gửi các sản phẩm đang chờ, tối đa 100 sản phẩm mỗi email, và có thể gửi nhiều email cho cùng Buyer trong ngày. Email đang thử lại được xử lý độc lập với sản phẩm mới.
- Worker kiểm tra hàng đợi khi khởi động và mỗi phút khi rảnh để xử lý email còn chờ hoặc đến hạn thử lại.
- Trước mỗi lần gửi/thử lại, kiểm tra tài khoản Buyer còn hoạt động, tùy chọn nhận email còn bật, token và địa chỉ nhận còn khớp, tất cả sản phẩm và gian hàng vẫn công khai. Bản tin không còn phù hợp bị hủy. Với bản tin đã thử gửi, giữ nguyên nội dung và không tách lại các sản phẩm còn hiển thị, vì lần gửi trước có thể đã được dịch vụ chấp nhận.
- Tắt nhận tin hủy các dòng/bản tin đang chờ. Liên kết trong email mở trang xác nhận; GET không thay đổi dữ liệu để tránh trình quét email vô tình hủy đăng ký. POST hủy đăng ký không cần đăng nhập, hỗ trợ `List-Unsubscribe`/one-click. Bật lại tạo token mới, nên liên kết cũ không thể hủy đồng ý mới. Một yêu cầu đã được chuyển ra dịch vụ email không thể thu hồi.
- API lịch sử trả 20 bản tin gần nhất, gồm chờ, thử lại, đã chuyển dịch vụ, thất bại, đã hủy và chưa xác định kết quả. `Sent` nghĩa là Resend chấp nhận yêu cầu, chưa xác nhận đã tới inbox. Không có webhook thống kê mở email/bounce trong phạm vi này.

## Cấu hình và vận hành

### Gửi thử khi đang chạy localhost

Đã thêm `scripts/Send-ProductEmailTest.ps1` để gửi một email kiểm tra riêng qua Resend, không khởi động worker và không gửi bản tin cho Buyer. Script đọc API key từ biến môi trường hoặc user-secrets hiện có, không ghi key vào mã nguồn. Có thể chạy từ thư mục gốc:

```powershell
.\scripts\Send-ProductEmailTest.ps1 -Recipient 'email-dang-ky-resend-cua-ban@example.com'
```

Địa chỉ gửi thử là `VYGO <onboarding@resend.dev>`. Khi chưa xác minh tên miền, dùng email người nhận đã đăng ký tài khoản Resend theo [giới hạn gửi thử của Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain). Liên kết trong email dùng frontend `http://localhost:5174` và backend `http://localhost:5278`, chỉ sử dụng được trên máy đang chạy VYGO.

Đã gửi một email thử theo yêu cầu người dùng; Resend trả HTTP thành công và email ID. Chưa xác nhận email đã tới inbox. User-secrets local đã có địa chỉ gửi thử và URL localhost; `ProductEmail:Enabled=false` để không phát bản tin tự động. Worker vẫn yêu cầu URL HTTPS khi bật gửi bản tin; script thử độc lập không thay đổi yêu cầu này. Nếu kết nối bị gián đoạn, dùng lại `-RequestId` được báo trong lỗi để thử lại cùng yêu cầu, tránh gửi trùng.

### Bật bản tin cho Buyer

Migration `20261116032857_ProductEmailDigests` tạo ba bảng subscription/queue/digest, thêm marker công khai và ngành hàng đã mua. Migration `20261212100000_SendProductEmailsOnPublication` cho phép lưu nhiều email mỗi ngày cho cùng Buyer. Khi triển khai, chạy migration bằng quy trình hiện tại rồi khởi động lại backend. Worker sẽ xử lý cả sản phẩm còn chờ từ lịch gửi cũ.

Catalog tồn tại trước migration (kể cả bản nháp cũ) được coi là mốc ban đầu, không phát email mới khi công khai lại. Lịch sử mua cũ có liên kết sản phẩm được backfill bằng ngành hàng hiện tại của sản phẩm; không thể khôi phục chắc chắn ngành hàng trong quá khứ. Import catalog quản trị cũng được coi là dữ liệu khởi tạo, không kích hoạt chiến dịch email.

Mẫu cấu hình nằm trong `VYGO_BE/VYGO_BE/appsettings.example.json`. Worker mặc định tắt. Cấu hình bằng secret/environment, không commit API key:

| Biến môi trường | Giá trị |
| --- | --- |
| `ProductEmail__Enabled` | `true` khi đã sẵn sàng gửi thật |
| `ProductEmail__ApiKey` | API key Resend có quyền gửi |
| `ProductEmail__From` | Ví dụ `VYGO <news@ten-mien-da-xac-minh>` |
| `ProductEmail__WebsiteUrl` | HTTPS origin/path công khai của frontend, không có query/fragment |
| `ProductEmail__PublicApiUrl` | HTTPS origin/path công khai của backend, để mở/hủy đăng ký từ email |

Chưa cấu hình hoặc `Enabled=false`: vẫn lưu nhu cầu, subscription và hàng đợi, không gọi dịch vụ gửi. Không dùng `localhost` làm URL trong email thật. Sau khi cấu hình cần khởi động lại backend. Chưa thực hiện gửi email thật trong quá trình kiểm thử.

IIS của `vygo.id.vn` đã bật worker, gửi từ `VYGO <news@vygo.id.vn>`. Link sản phẩm và link hủy đăng ký dùng cùng tên miền HTTPS. Resend đã chấp nhận thư mô phỏng của cấu hình này.

`IProductDigestSender` là adapter có thể thay thế. Adapter hiện tại gọi Resend bằng HTTP, đặt `Idempotency-Key` theo digest ID và lưu nguyên payload trước lần đầu gửi. Lỗi mạng, timeout, HTTP 408/409/429/5xx được thử lại với thời gian chờ tăng dần; lỗi khác chuyển `Failed`. Sau 23 giờ kể từ lần thử đầu, bản tin còn chưa xác nhận chuyển `Unknown`, không tự gửi tiếp vì [Resend chỉ giữ khóa chống trùng trong 24 giờ](https://resend.com/docs/dashboard/emails/idempotency-keys). Cần đối chiếu với dịch vụ email khi xử lý trạng thái này; không tạo lại yêu cầu mới một cách tự động.

Worker giữ SQL Server application lock theo session để chỉ một instance xử lý hàng đợi tại một thời điểm. Unique index `(BuyerId, ProductId)` ngăn tạo trùng hàng đợi. Không giữ database transaction trong lúc chờ HTTP. Không ghi body lỗi từ provider vào lịch sử.

API:

- `GET /api/v1/product-emails` trả tùy chọn của chính tài khoản Buyer đang đăng nhập. API bật/tắt bản tin đã được gỡ.
- `GET /api/v1/product-emails/history`: chỉ lịch sử của Buyer đang đăng nhập; không trả payload, email người khác hoặc token hủy đăng ký.
- `GET/POST /api/v1/product-emails/unsubscribe/{token}`: xác nhận/hủy đăng ký bằng token ngẫu nhiên 256 bit; trang có CSP và `Referrer-Policy: no-referrer`.

## Kiểm chứng

- Các bài kiểm thử email sản phẩm bao gồm yêu cầu báo giá đã gửi, yêu cầu nháp hoặc đã hủy, ngành hàng đã mua, gửi cho Buyer phù hợp đã đồng ý nhận email, lần công khai đầu tiên, gom bản tin, thử lại và hủy đăng ký.
- Build .NET và frontend đạt; EF xác nhận model khớp migration.
- Các ca Buyer onboarding kiểm tra ngành hàng chỉ có hiệu lực sau khi hoàn tất hồ sơ hợp lệ và dữ liệu checkbox từ trình duyệt cũ không ghi đè tùy chọn tắt email.
- Các ca `ProductEmails_*` chạy trên SQL Server kiểm tra quyền truy cập, chọn Buyer theo nhu cầu, đánh thức worker khi công khai lần đầu, gửi trước 09:00, nhiều email cùng ngày, gom nhiều sản phẩm, nội dung retry không đổi, kiểm tra sản phẩm/gian hàng, hủy đăng ký và token cũ, hết thời hạn chống trùng, lỗi vĩnh viễn, ngành hàng từ đơn đã hoàn tất và khóa xử lý giữa hai worker đồng thời. Có ca hoàn tất đơn qua luồng giao dịch thật rồi sửa ngành hàng sản phẩm để kiểm tra snapshot vẫn giữ nguyên.
- `ProductDigestSenderTests` dùng HTTP handler giả lập để kiểm tra khóa chống trùng, payload không đổi và phân loại lỗi HTTP 400/403/429/503; không gọi mạng/gửi email thật.
- Lượt regression Catalog/SalesWorkflow: 168/169 đạt. Ca `MarketplaceColumnFilters_KeepSellerAndBuyerSeparate_AndRequireAdmin` bị dữ liệu đơn hàng dùng chung làm kết quả có hai dòng; chạy riêng ca này đạt. Không sửa logic lọc đơn hàng trong thay đổi email.
- `scripts/product-emails-browser-smoke.mjs` dùng API giả lập để kiểm tra Buyer hoàn tất hồ sơ độc lập với API tùy chọn email và địa chỉ nhận email hiển thị ở trang tài khoản. Có kiểm tra VI/EN ở kích thước 1440, 390 và 320px.
