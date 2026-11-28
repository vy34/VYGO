import { authMessages } from './authMessages'
export type Locale = 'vi' | 'en'

const vi = {
  ...authMessages.vi,
  environment: 'Môi trường phát triển',
  phase: 'BƯỚC 01 · NỀN TẢNG DỰ ÁN',
  title: 'Kết nối nông sản Việt. Mở rộng cơ hội giao thương.',
  introduction:
    'VYGO kết nối nông dân, hợp tác xã và doanh nghiệp Việt Nam với người mua trong nước và quốc tế, dựa trên thông tin minh bạch và bằng chứng xác minh.',
  trust: 'Niềm tin có căn cứ',
  trustText: 'Hồ sơ L0–L3 với bằng chứng và lịch sử xét duyệt.',
  domestic: 'Giao dịch nội địa',
  domesticText: 'Gửi yêu cầu mua, nhận đề xuất và xác nhận điều kiện.',
  international: 'Kết nối quốc tế',
  internationalText: 'Yêu cầu báo giá và lựa chọn nhà cung cấp phù hợp.',
  statusTitle: 'Kiểm tra kết nối',
  statusDescription: 'Kiểm tra Frontend, API và kết nối SQL Server trong môi trường local.',
  frontend: 'Ứng dụng giao diện',
  api: 'Dịch vụ API',
  database: 'Kết nối cơ sở dữ liệu',
  ready: 'Sẵn sàng',
  checking: 'Đang kiểm tra…',
  unavailable: 'Chưa kết nối',
  apiHint: 'Khởi động Backend ở cổng 5278 rồi thử lại.',
  databaseHint: 'Kiểm tra SQL Server, cấu hình kết nối và chạy migration theo README.',
  retry: 'Kiểm tra lại',
  nextTitle: 'Tiếp theo: tài khoản và phân quyền',
  nextDescription: 'Xây dựng đăng ký, đăng nhập và quyền Buyer / Seller / Admin trên nền tảng vừa thiết lập.',
  footer: 'Bản khởi tạo local · Chưa mở giao dịch',
  language: 'Ngôn ngữ',
}

type Messages = { [Key in keyof typeof vi]: string }

const en: Messages = {
  ...authMessages.en,
  environment: 'Development environment',
  phase: 'STEP 01 · PROJECT FOUNDATION',
  title: 'Vietnamese agriculture. Global trade opportunities.',
  introduction:
    'VYGO connects Vietnamese farmers, cooperatives and businesses with domestic and international buyers through transparent information and verification evidence.',
  trust: 'Evidence behind trust',
  trustText: 'L0–L3 profiles with evidence and a review history.',
  domestic: 'Domestic trade',
  domesticText: 'Send a purchase request, receive an offer and agree on terms.',
  international: 'International connections',
  internationalText: 'Request quotations and find suitable suppliers.',
  statusTitle: 'Connection check',
  statusDescription: 'Check the frontend, API and SQL Server connection in the local environment.',
  frontend: 'Frontend application',
  api: 'API service',
  database: 'Database connection',
  ready: 'Ready',
  checking: 'Checking…',
  unavailable: 'Disconnected',
  apiHint: 'Start the backend on port 5278 and try again.',
  databaseHint: 'Check SQL Server, connection settings and apply migrations as described in README.',
  retry: 'Check again',
  nextTitle: 'Next: accounts and permissions',
  nextDescription: 'Build registration, login and Buyer / Seller / Admin permissions on this foundation.',
  footer: 'Local foundation · Trading is not available yet',
  language: 'Language',
}

export const messages: Record<Locale, Messages> = { vi, en }
