# VYGO

Cập nhật 23/11/2026: đã thêm module nhận tiền hàng tự động qua SePay Bank Hub, QR theo đợt thanh toán, inbox/đối soát/outbox và màn hình ngân hàng Seller/Admin. Mặc định chưa bật kết nối thật; xem [cấu hình và kiểm chứng thanh toán tự động](DOC/verification/AUTOMATIC-BANK-PAYMENTS.md).

Cập nhật 16/11/2026: đã triển khai luồng **Seller L3 → Admin thẩm định → người thứ hai phê duyệt**, MFA cho thao tác L3, bằng chứng private và grant có hiệu lực/phụ thuộc. Xem [ADR L3](DOC/decisions/ADR-0008-l3-verification.md), [hướng dẫn và kiểm chứng](DOC/verification/L3-VERIFICATION-2026-11-16.md). Mặc định chưa bật chính sách nhận hồ sơ/cấp thật; các mô tả hiện trạng cũ bên dưới không thay thế báo cáo này.

Khi clone repo, sao chép `VYGO_BE/VYGO_BE/appsettings.example.json` thành `VYGO_BE/VYGO_BE/appsettings.json` và điền thông tin SQL Server của bạn. File `appsettings.json` chỉ lưu local, được Git bỏ qua để tránh đưa mật khẩu lên GitHub.

Nền tảng kết nối nông sản Việt Nam với người mua nội địa và quốc tế.

Nguồn yêu cầu chính: [Đặc tả VYGO v1.0](DOC/VYGO_Dac_ta_Thiet_ke_ky_thuat_DATN_v1.0.docx), ngày 08/11/2026. Bản VYBE Trade là tài liệu tham chiếu; kiến trúc React + API C# của VYGO được ưu tiên.

## Trạng thái — Nền tảng, tài khoản và hồ sơ nhà cung cấp

Đã có:

- React + TypeScript strict + Vite + React Router; giao diện Việt/Anh cho máy tính và điện thoại.
- ASP.NET Core backend gom trong project `VYGO_BE`, chia thư mục theo chức năng; test giữ project riêng. Xem [bản đồ backend](VYGO_BE/ARCHITECTURE.md).
- EF Core SQL Server, ASP.NET Core Identity với khóa `Guid`, migrations `InitialIdentity` và `AddAuthenticationSessions`.
- Swagger, CORS theo allowlist, lỗi ProblemDetails kèm `traceId`.
- Đăng ký Buyer/Seller, đăng nhập, đăng xuất, giữ phiên; phân quyền Buyer/Seller/Admin ở cả API và UI.
- Trang tổng quan công khai: giới thiệu VYGO, bộ lọc giải pháp Buyer/Seller, hai luồng giao dịch, giải thích L0–L3 và FAQ; có menu mobile và liên kết đăng ký chọn sẵn vai trò.
- Trang `/suppliers`: tìm kiếm không dấu, lọc theo nhóm nông sản/thị trường/cấp xác minh/loại người bán/địa phương, sắp xếp, phân trang và chuyển danh sách/lưới; dữ liệu thật từ API/SQL.
- Trang `/suppliers/:id`: hồ sơ công khai; `/seller/profile`: Seller tạo/sửa hồ sơ, lưu nháp, công khai/ẩn và kiểm soát phiên bản khi lưu.
- Access JWT 15 phút trong bộ nhớ, refresh cookie HttpOnly xoay vòng, phiên mặc định tối đa 30 ngày, bảo vệ CSRF và rate limit.
- Cấu hình mẫu, CI build và integration tests trên SQL Server riêng.

Đăng ký thành công sẽ đăng nhập ngay và vào khu vực theo vai trò đã chọn. Không có tài khoản/mật khẩu mặc định. Admin được tạo bằng công cụ local riêng, không qua đăng ký công khai. Đã có hồ sơ người bán cơ bản; đã có onboarding Buyer/Seller lưu server, Admin đối chiếu và duyệt L1/L2 có bằng chứng/lịch sử. Chưa triển khai catalog sản phẩm công khai, gửi RFQ, giao dịch, OCR, xác minh email hoặc đặt lại mật khẩu. Chi tiết: [thiết kế xác thực](DOC/decisions/ADR-0002-authentication.md), [hồ sơ nhà cung cấp](DOC/decisions/ADR-0003-suppliers.md).

Hai trang `/login` và `/register` dùng cùng nhận diện nền sáng, xanh VYGO và chữ Lora với trang chủ. Desktop dùng một ảnh giỏ xoài đơn giản, không ghép lớp trang trí; form đăng ký và lựa chọn vai trò xếp một cột trên mọi kích thước màn hình. Đăng ký có họ tên và tên doanh nghiệp riêng, chọn Buyer/Seller ở đầu form, giữ vai trò qua URL và đường dẫn quay lại sau xác thực. Tên doanh nghiệp bắt buộc với cả Buyer và Seller, cần 2–200 ký tự sau khi bỏ khoảng trắng đầu/cuối, được kiểm tra ở cả form và API, lưu trong tài khoản và điền sẵn khi tạo hồ sơ người bán. Nút hiện/ẩn mật khẩu dùng icon mắt có nhãn truy cập Việt/Anh. CSS tại `VYGO_FE/src/features/auth/styles/AuthPage.css`; kiểm tra: [Giao diện xác thực](DOC/verification/AUTH-REDESIGN.md), [Tên doanh nghiệp](DOC/verification/AUTH-COMPANY-NAME.md).

Quy tắc nhấn mạnh dùng chung cho toàn hệ thống nằm tại `VYGO_FE/src/shared/styles/emphasis.css`: tiêu đề, nút chính, nhãn form, thông tin quan trọng và trạng thái đang chọn đậm/rõ hơn; mô tả giữ độ nhẹ tương đối. Áp dụng cho trang chủ, đăng nhập/đăng ký, danh sách/chi tiết nhà cung cấp, khu vực Buyer/Seller/Admin và hồ sơ người bán. Kiểm tra: [Độ tương phản và điểm nhấn](DOC/verification/SYSTEM-EMPHASIS.md).

## Cấu trúc

```text
VYGO_FE/
  src/app/                  # Route, layout và CSS nền của ứng dụng
  src/features/             # Chia theo nghiệp vụ: auth, catalog, onboarding, trade...
    <feature>/pages/        # Các màn hình của chức năng
    <feature>/components/   # Component nghiệp vụ
    <feature>/api/          # Gọi API
    <feature>/model/        # Quy tắc, validation và xử lý dữ liệu
    <feature>/styles/       # CSS riêng của chức năng
  src/shared/components/    # Form, dialog, bảng, icon dùng chung
  src/shared/api/           # HTTP client
  src/shared/i18n/          # Từ điển Việt/Anh
  src/shared/styles/        # Theme và quy tắc giao diện dùng chung
  ARCHITECTURE.md           # Bản đồ tìm code và quy tắc đặt file mới
VYGO_TRANSLATION/          # Service dịch Việt ↔ Anh miễn phí (OPUS-MT, Python); xem README trong thư mục
VYGO_BE/
  VYGO_BE/                  # Project backend duy nhất chạy ứng dụng
    Features/               # Auth, Catalog, Onboarding, Suppliers, Trade...
      <feature>/            # Controllers, Contracts, Models, Services, Persistence
    Shared/                 # Đăng ký DI, DbContext và migrations
  VYGO.Tests/               # Project test, chia thư mục theo chức năng
  ARCHITECTURE.md           # Bản đồ backend và hướng dẫn tìm code
DOC/
  decisions/                # Quyết định kiến trúc và nghiệp vụ còn mở
```

Backend tổ chức theo chức năng trong một project; controller gọi service, DTO và model tách trách nhiệm. Phần dùng chung ở `Shared`. Xem [ADR-0009](DOC/decisions/ADR-0009-backend-feature-folders.md).

## Yêu cầu môi trường

- Node.js 22.20+ (hoặc bản Node đáp ứng `engines` của Vite đang khóa trong package-lock), npm.
- .NET SDK hỗ trợ target `net8.0`; máy hiện tại đã kiểm tra với SDK 9.0.302 và runtime .NET 8.
- SQL Server TCP trên `127.0.0.1`, database **VYGO**, theo khóa `ConnectionStrings:ConnectionString` trong `VYGO_BE/VYGO_BE/appsettings.json`.
- EF CLI 8.0.22 để thao tác migration. Nếu chưa có: `dotnet tool install --global dotnet-ef --version 8.0.22`.

## Chạy Backend và khởi tạo database

Từ thư mục gốc `E:\VYGO`, mở PowerShell:

```powershell
dotnet restore .\VYGO_BE\VYGO_BE.sln
dotnet build .\VYGO_BE\VYGO_BE.sln --no-restore
dotnet ef database update --project .\VYGO_BE\VYGO_BE --startup-project .\VYGO_BE\VYGO_BE -- --environment Development
dotnet run --project .\VYGO_BE\VYGO_BE --launch-profile http
```

API: <http://localhost:5278>. Swagger: <http://localhost:5278/swagger>.

`appsettings.json` khai báo nơi kết nối; chính lệnh `dotnet ef database update` tạo database `VYGO` nếu chưa có và áp dụng migration. Bốn migration hiện tại tạo Identity, các role/phiên/refresh token, hồ sơ nhà cung cấp và cột tên doanh nghiệp tùy chọn trên tài khoản. Ứng dụng không tự tạo hoặc sửa database lúc khởi động. Database local VYGO đã cập nhật migration `AddUserCompanyName`. Nếu đang chạy API bằng Visual Studio, khởi động lại phiên debug sau khi cập nhật code để nạp hợp đồng đăng ký mới.

Backend dùng đúng `ConnectionStrings:ConnectionString` cho cả Development và môi trường khác, trừ khi override chính khóa này qua biến môi trường/user-secrets. `EasyTestConnectionString` chỉ là cấu hình dự phòng do chủ dự án cung cấp, không được dùng tự động. Cấu hình LocalDB của bước đầu đã được bỏ khỏi Development.

Nếu dùng SQL Server khác, đặt biến môi trường **trong cùng cửa sổ PowerShell trước các lệnh EF/run**:

```powershell
$env:ConnectionStrings__ConnectionString = 'Server=.\SQLEXPRESS;Database=VYGO;Integrated Security=true;Encrypt=true;TrustServerCertificate=true;Connect Timeout=3'
```

Có thể dùng user-secrets thay cho biến môi trường:

```powershell
dotnet user-secrets set 'ConnectionStrings:ConnectionString' '<connection-string-local>' --project .\VYGO_BE\VYGO_BE
```

File `VYGO_BE/.env.example` chỉ là tài liệu biến môi trường, ASP.NET Core không tự đọc `.env`. Production phải cấp connection string riêng và cấu hình HTTPS/CORS theo môi trường. `TrustServerCertificate=true` trong ví dụ dành cho SQL local.

## Chạy Frontend

Mở cửa sổ PowerShell thứ hai:

```powershell
Set-Location E:\VYGO\VYGO_FE
npm ci
npm run dev
```

Mở <http://localhost:5174>. Các trang `/register`, `/login`, `/buyer`, `/seller`, `/admin` đã có. Khi mở khu vực riêng, khách chưa đăng nhập thấy hộp thoại yêu cầu đăng nhập: có thể đăng nhập, tạo tài khoản hoặc tiếp tục xem nhà cung cấp. Buyer chưa hoàn tất hồ sơ sẽ vào `/buyer/onboarding` sau đăng nhập/đăng ký, thực hiện 4 bước rồi trở về đường dẫn đã chọn (giữ cả bộ lọc và vị trí trang). Seller có onboarding riêng; Admin vào hàng đợi xét L2 tại workspace. API kiểm tra vai trò và chủ sở hữu. Trang kiểm tra kết nối của bước 01 chuyển sang `/system`, chỉ có trong Development. Cổng 5174 được cố định; Vite lắng nghe LAN để điện thoại cùng mạng có thể truy cập.

Onboarding dành cho người mua trong nước và quốc tế, gồm thông tin công ty, nhu cầu tìm nguồn hàng, tiêu chí xác minh và xem lại/xác nhận. Tên công ty, người liên hệ và email được điền sẵn từ tài khoản; hỗ trợ Việt/Anh và mobile, giao diện desktop gọn tối đa 1160px. Quốc gia dùng lookup có tìm kiếm tên Việt/Anh hoặc mã, lưu mã quốc gia và hỗ trợ bản nháp cũ. Tiến độ và trạng thái hoàn tất được lưu qua **API/SQL theo tài khoản**, có khôi phục trên thiết bị khác; trình duyệt giữ bản nháp chưa đồng bộ. Buyer có thể sửa nhu cầu tại `/buyer/onboarding?edit=1` và tìm nhà cung cấp theo ngành hàng/cấp xác minh từ workspace. Chi tiết phạm vi và kiểm tra: [Buyer onboarding](DOC/verification/BUYER-ONBOARDING.md).

Trang `/` là tổng quan cho khách chưa đăng nhập, tham khảo bố cục do chủ dự án cung cấp và giữ nhận diện VYGO. Khách có thể lọc giải pháp, chuyển luồng nội địa/quốc tế, tìm hiểu từng cấp xác minh và mở FAQ mà không cần API hoạt động. Nút “Tôi là người mua/người bán” dẫn đến `/register?role=Buyer` hoặc `/register?role=Seller`, chọn sẵn vai trò tương ứng. Menu “Nhà cung cấp” mở `/suppliers` dùng dữ liệu thật từ Backend.

Bản đồ kết nối trong hero cho phép chọn thị trường Việt Nam/EU/Hoa Kỳ; nút “Khám phá nhà cung cấp” mở danh sách theo thị trường đã chọn. Cụm chọn nông sản đã được bỏ; liên kết không tự áp dụng bộ lọc cà phê. Bản đồ dùng dữ liệu Natural Earth lưu local, làm nổi bật Việt Nam và thị trường được chọn theo tông xanh VYGO; tuyến cong có điểm sáng chuyển động, vòng sáng tại điểm kết nối và nút dừng/bật hiệu ứng. Thẻ nguồn cung dùng ảnh ruộng bậc thang minh họa nông sản Việt nói chung. Ảnh Pexels và nguồn bản đồ được ghi tại `VYGO_FE/public/images/connection/CREDITS.md`; đây là nội dung minh họa, không phải hồ sơ nhà cung cấp hoặc giao dịch trực tiếp. Mobile đưa nút chọn thị trường xuống dưới bản đồ; trang hỗ trợ giảm chuyển động. Tạo lại bản đồ bằng `node scripts/generate-connection-map.mjs` từ thư mục gốc.

Bản đồ giữ nguyên địa lý và đường nối, được thu gọn trong khung tối đa 1240px với bảng thị trường bên phải. Chọn Việt Nam/EU/Hoa Kỳ cập nhật thông tin trong bảng; ba thẻ gạo/cà phê/hạt điều mở danh sách theo cả sản phẩm và thị trường, còn nút khám phá chung chỉ lọc thị trường. Mobile đưa bảng xuống dưới, thẻ nông sản xếp ngang. Nền sáng trơn, lục địa rõ nét và nhãn nền trắng; điểm đến đang chọn và tuyến nối màu xanh, điểm chuyển động dọc tuyến màu vàng. Ảnh ruộng chỉ còn trong thẻ nguồn cung nhỏ. Kiểm tra: [Bản đồ kết nối](DOC/verification/HOME-WORLD-MAP.md).

Phần xác minh và FAQ dùng bố cục nghệ thuật với thẻ vòm L0–L3, hồ sơ giấy xếp lớp, minh họa lá bằng SVG, chữ Lora và bảng màu xanh VYGO/sage trên nền trắng sáng. Font được lưu local kèm giấy phép tại `VYGO_FE/public/fonts/lora`. Nội dung và phạm vi xác minh được giữ nguyên; FAQ hỗ trợ nút chuyển, chọn số câu hỏi, bàn phím và vuốt trên điện thoại. Kiểm tra giao diện: [Trust và FAQ](DOC/verification/TRUST-FAQ-ART-DIRECTION.md).

Toàn ứng dụng dùng một file quy chuẩn [theme.css](VYGO_FE/src/shared/styles/theme.css) cho font Sans/Lora, cỡ chữ, độ đậm và màu sắc, nạp một lần từ `main.tsx`. Cỡ gốc chuẩn 16px, nội dung 14–15px, chữ phụ tối thiểu 12px; hero overview tối đa 44px và tiêu đề section 24–32px. CSS của overview, onboarding, đăng nhập/đăng ký, danh bạ, hồ sơ, workspace và thông báo đều dùng biến từ file này. Bố cục, bo góc, khoảng cách section và hiệu ứng của trang chủ vẫn ở `overview-theme.css`; footer giữ xanh đậm/vàng nhạt với màu được quản lý trong theme chung. Phần chọn L0–L3 và chi tiết nằm bên trái, giới thiệu nằm bên phải trên desktop; mobile giữ giới thiệu trước. Khối tham gia cuối trang và hai đoạn mô tả phụ của quy trình đã được bỏ. Hướng dẫn và kiểm tra: [Theme dùng chung](DOC/verification/SHARED-THEME.md), [Giao diện overview](DOC/verification/OVERVIEW-UNIFIED-THEME.md).

## Đưa hồ sơ lên danh sách nhà cung cấp

Seller sau đăng ký/đăng nhập được đưa vào onboarding 4 bước tại `/seller/onboarding`: thông tin doanh nghiệp, sản phẩm & năng lực, giấy phép & chứng nhận, xem lại & hoàn tất. Giao diện Việt/Anh dùng theme chung và hỗ trợ điện thoại. Hồ sơ lưu API/SQL, bản gốc lưu private ngoài wwwroot. Seller có thể hoàn tất L0; L1 và L2 chỉ được cấp sau khi Admin đối chiếu và phê duyệt. Nộp giấy tờ chỉ tạo hồ sơ chờ duyệt theo [ADR-0006](DOC/decisions/ADR-0006-admin-review-l1.md). Hoàn tất không tự công khai hồ sơ. Quy tắc, API và giới hạn: [ADR-0004](DOC/decisions/ADR-0004-onboarding-verification.md). Chi tiết và kiểm tra: [Seller onboarding](DOC/verification/SELLER-ONBOARDING.md).

1. Đăng ký hoặc đăng nhập tài khoản Seller.
2. Mở “Khu vực của tôi” → “Quản lý hồ sơ nhà cung cấp”, hoặc `/seller/profile`.
3. Nhập tên, loại Nông dân/HTX/Doanh nghiệp, tỉnh/thành, giới thiệu tiếng Việt và chọn ít nhất một nhóm nông sản. Tiếng Anh, thị trường và sản lượng/tháng là thông tin bổ sung.
4. Lưu bản nháp để kiểm tra; bật “Công khai hồ sơ” rồi lưu khi muốn xuất hiện ở `/suppliers`.
5. Tắt công khai và lưu để ẩn khỏi danh sách và đường dẫn công khai.

Hồ sơ mới ở L0; backend tự cấp L1 khi nộp đủ giấy tờ cơ bản, Admin xét L2. Người bán không được tùy ý sửa cấp qua request hồ sơ. Sản lượng và thị trường là thông tin tự khai. Không có dữ liệu doanh nghiệp mẫu được thêm vào VYGO; danh sách rỗng cho đến khi Seller công khai hồ sơ. Dữ liệu DEMO trong ảnh kiểm thử chỉ nằm trong database QA riêng và được dọn sau kiểm thử.

## Tạo Admin

Sau khi cập nhật database, chạy từ thư mục gốc:

```powershell
.\scripts\Create-Admin.ps1 -Email 'admin@your-domain.example'
```

Script hỏi mật khẩu qua nhập ẩn, truyền bằng biến môi trường tạm thời và xóa/khôi phục biến sau khi xong. Dùng email mới; công cụ không nâng quyền tài khoản đã tồn tại. Mật khẩu cần 10–128 ký tự, chữ hoa, chữ thường, số và ký tự đặc biệt. Sau đó đăng nhập qua giao diện như tài khoản thường; quyền Admin mở `/admin`.

Development tự tạo khóa JWT tạm trong bộ nhớ nếu chưa cấu hình. Khi API khởi động lại, access token cũ hết hiệu lực, frontend lấy token mới bằng refresh cookie. Ngoài Development phải cấp `Jwt__SigningKey` ngẫu nhiên tối thiểu 32 byte; xem `VYGO_BE/.env.example`. Không lưu signing key hoặc thông tin bootstrap Admin vào source.

## Chạy trên máy tính và điện thoại

VYGO là web responsive: máy tính, tablet và điện thoại dùng cùng ứng dụng qua trình duyệt. Các luồng phát triển tiếp theo phải hỗ trợ màn hình nhỏ, thao tác chạm, form và bảng phù hợp mobile.

1. Khởi động Backend và Frontend theo các lệnh trên, giữ cả hai chạy trên máy tính.
2. Điện thoại kết nối cùng mạng Wi-Fi với máy tính.
3. Dùng IP Wi-Fi của máy tính (xem dòng Network do Vite in ra, hoặc IPv4 trong `ipconfig`). Điện thoại mở `http://<IP-máy-tính>:5174`.
4. Để `VITE_API_BASE_URL` trống. Trình duyệt điện thoại gọi cùng host Frontend; Vite chuyển tiếp `/api` và `/health` đến Backend trên máy tính. Không đặt URL `localhost:5278` vào browser client vì localhost trên điện thoại là chính điện thoại.

Không cần mở API hoặc SQL Server ra mạng LAN để dùng cấu hình proxy này. CORS giữ allowlist hiện có; không cần bật wildcard cho điện thoại.

Nếu điện thoại không mở được trang, kiểm tra cùng Wi-Fi, mạng khách/AP isolation và quyền truy cập Node.js trên Windows Firewall. Với mạng nhà/trường đã đặt là **Private**, có thể chạy helper sau trong PowerShell Administrator để chỉ mở TCP 5174 cho thiết bị trong cùng subnet:

```powershell
.\scripts\Enable-LanAccess.ps1
```

Nếu Windows đang phân loại Wi-Fi là **Public**, helper hỗ trợ lựa chọn tường minh `-NetworkProfile Public`; rule vẫn chỉ áp dụng cho TCP 5174 từ cùng subnet. Xem profile hiện tại bằng `Get-NetConnectionProfile`.

Helper không đổi network profile hay tắt firewall. Khi không cần, xóa rule bằng `Remove-NetFirewallRule -Name 'VYGO-Frontend-Private-LAN'` (hoặc `VYGO-Frontend-Public-LAN` nếu đã chọn Public). Kiểm thử LAN qua HTTP là cho phát triển; truy cập từ Internet sẽ cần hosting HTTPS ở giai đoạn deploy.

Mặc định, Vite proxy `/api` và `/health` đến `http://localhost:5278`. Có thể sao chép `.env.example` thành `.env.local` để đổi cấu hình. `VITE_API_BASE_URL` để trống khi dùng proxy; nếu đặt origin API trực tiếp thì origin Frontend phải được Backend cho phép qua CORS. Biến `VITE_*` là công khai trong bundle, không chứa secrets.

Nếu cổng 5278 đã được dùng, dừng bản API cũ do bạn đang chạy hoặc dùng cổng khác:

```powershell
# Terminal Backend
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet run --project E:\VYGO\VYGO_BE\VYGO_BE --no-launch-profile --urls http://localhost:15278

# Terminal Frontend, trước npm run dev
$env:API_PROXY_TARGET = 'http://localhost:15278'
```

`vite preview` chỉ phục vụ bản build tĩnh, không có dev proxy. Khi kiểm tra bản build với API, cấu hình `VITE_API_BASE_URL` trước `npm run build`, hoặc cấu hình reverse proxy khi deploy.

## Endpoint nền tảng

| Endpoint | Mục đích | Kết quả |
| --- | --- | --- |
| `GET /api/v1/system/info` | Tên và phiên bản ứng dụng | 200 |
| `GET /health/live` | Tiến trình API đang hoạt động | 200, không phụ thuộc SQL |
| `GET /health/ready` | Kết nối được database cấu hình | 200 nếu kết nối được; 503 nếu không |
| `GET /swagger/index.html` | Tài liệu API | Chỉ Development |

Health response không chứa connection string hoặc chi tiết exception. Readiness hiện kiểm tra kết nối SQL, chưa chứng minh schema đã được cập nhật; kiểm tra migration bằng EF CLI.

## Kiểm tra trước khi chuyển bước

```powershell
dotnet build .\VYGO_BE\VYGO_BE.sln --configuration Release
dotnet test .\VYGO_BE\VYGO_BE.sln --configuration Release --no-build
dotnet ef migrations has-pending-model-changes --project .\VYGO_BE\VYGO_BE --startup-project .\VYGO_BE\VYGO_BE -- --environment Development
Set-Location .\VYGO_FE
npm run build
```

Integration tests dùng connection từ `VYGO_TEST_CONNECTION`, hoặc từ appsettings nếu không đặt biến. Mỗi fixture tự tạo database `VYGO_AuthTests_<guid>`, xác nhận đúng tên trước khi migrate/xóa, rồi tự xóa database test. SQL account cần quyền tạo database test; không chạy các test này vào dữ liệu VYGO. CI cấp SQL Server container riêng cho tests. Hiện có 61 bài test cho xác thực, hồ sơ/danh bạ, onboarding Buyer/Seller, tệp private, Admin đối chiếu và duyệt L1/L2. Kiểm tra giao diện: `node scripts/onboarding-browser-smoke.mjs` với Vite đang chạy; dùng API giả lập và không tạo dữ liệu demo trong SQL thật.

Khi hai server đang chạy, kiểm tra `http://localhost:5174/health/live` và `http://localhost:5174/health/ready` để xác nhận proxy. Kết quả bước 02: [25 integration tests và kiểm tra trình duyệt](DOC/verification/STEP-02-AUTH.md).

## Bước tiếp theo — Danh mục sản phẩm

Seller đăng/sửa/ẩn sản phẩm, ảnh, đơn vị, số lượng tối thiểu, giá tham khảo và danh mục công khai. Trước khi triển khai Purchase Request/Commission, cần phân biệt các quyết định đã chốt với đề xuất trong [ADR-0001](DOC/decisions/ADR-0001-foundation.md).
