# Báo Cáo Tổng Hợp Kiến Trúc, Nghiệp Vụ & Quy Trình Hệ Thống 7Bank

> **Mục đích tài liệu:** Tổng hợp toàn diện cấu trúc mã nguồn, thiết kế cơ sở dữ liệu, các quy trình nghiệp vụ cốt lõi và mức độ hoàn thiện thực tế của dự án **7Bank Digital Banking** tính đến thời điểm hiện tại.

---

## 1. Tổng Quan Dự Án & Hiện Trạng Các Nhánh (Branches)

Hệ thống được tổ chức theo mô hình đa kênh gồm **Backend (Modular Monolith)**, **Web Portal (Đa vai trò)**, **Mobile App** và **AI Service (dự kiến)**:

| Thành phần | Thư mục | Công nghệ chính | Trạng thái hiện tại |
| :--- | :--- | :--- | :--- |
| **Backend Core** | `backend/` | Java 21, Spring Boot 3.3.5, Spring Modulith 1.2.4, PostgreSQL 16, Flyway, JWT (`jjwt 0.12.6`) | ✅ Đã hoàn thiện 2 module `identity` và `banking`, chạy ổn định trong Docker Compose (`:8080`). |
| **Web Portal** | `web-portal/` | React 18, TypeScript, Vite (`:5174`), TailwindCSS, Axios, React Router v6 | ✅ Đã xây dựng hoàn chỉnh luồng Auth, Admin RBAC và Customer Core Banking (đang nằm ở nhánh `web-portal`). |
| **Mobile App** | `frontend/` | React Native 0.88, Expo ~58, TypeScript | 🟡 Đầy đủ giao diện màn hình ngân hàng số, hiện vẫn sử dụng dữ liệu giả lập (`src/data/mock*.ts`), chưa nối API thật. |
| **AI Service** | `ai_service/` | *(Dự kiến cho Phần 3)* | ⏳ Thư mục đang trống; dự kiến phục vụ Chatbot AI, trích xuất Intent & bàn giao Ticket. |
| **Hạ tầng Docker** | `docker-compose.yml` | PostgreSQL 16 (`7BANK-postgres`), Backend (`7BANK-backend`), Mailpit (`7BANK-mailpit`) | ✅ Đã cấu hình sẵn; hỗ trợ gửi mail test qua Mailpit hoặc Gmail SMTP qua biến môi trường `.env`. |

> **Lưu ý quan trọng về Git Branch:**
> Hiện tại workspace đang đứng ở nhánh `main` (chứa `backend/` gốc sau PR #2 và `frontend/`). Toàn bộ mã nguồn `web-portal/` cùng các bản vá CORS, tìm kiếm JPA PostgreSQL và tự động cấp tài khoản ngân hàng đang nằm trên nhánh **`web-portal`** (chưa merge vào `main`).

---

## 2. Kiến Trúc Hệ Thống & Thiết Kế Dữ Liệu

### 2.1. Kiến trúc Modular Monolith (Backend)

Backend áp dụng **Spring Modulith** để tách biệt ranh giới nghiệp vụ thành 3 gói cấp cao trong `com.7BANK.bank`:

1. **`identity`** — Quản lý định danh, xác thực JWT, xác thực Email OTP, phân quyền RBAC và quản trị người dùng.
2. **`banking`** — Quản lý tài khoản thanh toán, chuyển khoản, thẻ, tiết kiệm trực tuyến và khoản vay.
3. **`shared`** — Thành phần dùng chung (`ApiResponse`, `GlobalExceptionHandler`, `CorsConfig`, `SecurityUtils`, các ngoại lệ `BusinessRuleException`, `ResourceNotFoundException`).

Hai module `identity` và `banking` **không truy cập trực tiếp repository hay bảng dữ liệu của nhau**, mà giao tiếp qua **Contracts & Integration Events**:

```mermaid
flowchart LR
    WP["Web Portal (:5174)"] -->|REST API + JWT| ID["Module: identity"]
    WP -->|REST API + JWT| BK["Module: banking"]
    BK -->|IdentityQueryContract| ID
    ID -->|UserRegisteredEvent (AFTER_COMMIT)| BK
    ID -->|EmailVerificationRequestedEvent| MAIL["SMTP / Mailpit"]
```

* **Contract đồng bộ:** `IdentityQueryContract` cho phép `banking` tra cứu thông tin tóm tắt khách hàng (`UserSummaryDto`: `customerTier`, `kycBiometricVerified`...) khi tính phí hoặc kiểm tra hạn mức.
* **Integration Event bất đồng bộ:** Khi khách hàng xác thực email thành công, `identity` phát ra `UserRegisteredEvent`. `BankingEventListener` lắng nghe tại pha `AFTER_COMMIT` để tự động mở tài khoản thanh toán mặc định.

### 2.2. Kiến trúc Cơ Sở Dữ Liệu (PostgreSQL — Tách Schema)

Flyway tự động quản lý migration từ `V1` đến `V4` trên 2 schema độc lập (không tạo khóa ngoại vật lý xuyên schema):

#### Schema `identity`
* `identity.users`: Lưu thông tin tài khoản, `role` (`CUSTOMER`, `AGENT`, `TEAM_LEAD`, `ADMIN`), `status` (`PENDING_VERIFICATION`, `ACTIVE`, `LOCKED`, `SUSPENDED`), `email_verified`, `kyc_biometric_verified`, `customer_tier` (`STANDARD`, `Mauve Premier`, ...), `assigned_team`.
* `identity.refresh_tokens`: Lưu Refresh Token theo từng thiết bị (`device_info`), hỗ trợ thu hồi (`revoked`) khi đăng xuất hoặc đổi quyền.
* `identity.email_verification_tokens`: Lưu mã OTP đã băm **SHA-256** (`otp_hash`), thời điểm hết hạn (`expires_at`), số lần nhập sai (`attempt_count`), trạng thái đã dùng (`used`).

#### Schema `banking`
* `banking.accounts`: Tài khoản thanh toán (`account_number` 10 chữ số, `balance`, `daily_limit` mặc định `50.000.000 VND`, `version` phục vụ Optimistic Locking).
* `banking.transactions`: Lịch sử giao dịch (`reference_code` dạng `TRF...`, `from_account_id`, `to_account_number`, `to_bank_code`, `amount`, `fee`, `transfer_channel`, `auth_method`, `status`).
* `banking.cards`: Thẻ ghi nợ/tín dụng (`card_number_masked`, `card_last4`, `card_type`, `is_virtual`, `credit_limit`, `pin_hash`, `status`).
* `banking.savings_accounts`: Sổ tiết kiệm trực tuyến (`principal_amount`, `term_months`, `interest_rate`, `status`, `maturity_date`).
* `banking.loans`: Hồ sơ vay (`loan_type`, `requested_amount`, `term_months`, `interest_rate`, `collateral_value`, `monthly_income`, `status`).

---

## 3. Phân Tích Chi Tiết Nghiệp Vụ & Quy Trình Đã Triển Khai

### 3.1. Nghiệp vụ Định danh, Xác thực & Kích hoạt OTP (`identity`)

#### Quy trình Đăng ký & Xác thực Email (2 bước bắt buộc)
1. **Đăng ký (`POST /api/v1/auth/register`):**
   * Kiểm tra trùng `username`, `email`, `phone`.
   * Mã hóa mật khẩu (và mã PIN giao dịch nếu có) bằng **BCrypt (strength 12)**.
   * Hệ thống **ép cứng** `role = CUSTOMER`, `status = PENDING_VERIFICATION`, `emailVerified = false`, `customerTier = STANDARD`.
   * Sinh mã OTP 6 chữ số ngẫu nhiên (`OtpUtil`), băm SHA-256 lưu vào `email_verification_tokens` (hiệu lực **15 phút**).
   * Phát `EmailVerificationRequestedEvent` để gửi email OTP. **Lưu ý:** Ở bước này chưa cấp JWT và chưa tạo tài khoản ngân hàng.
2. **Xác thực OTP (`POST /api/v1/auth/verify-email`):**
   * Kiểm tra OTP còn hạn, chưa dùng và chưa vượt quá **5 lần nhập sai** (`max-attempts = 5`).
   * Nếu khớp: đánh dấu token `used = true`, chuyển user sang `status = ACTIVE`, `emailVerified = true`.
   * Phát `UserRegisteredEvent` $\rightarrow$ `BankingEventListener` tự động cấp 1 tài khoản thanh toán mặc định (số dư `0 VND`, hạn mức ngày `50.000.000 VND`).
3. **Gửi lại OTP (`POST /api/v1/auth/resend-verification`):**
   * Áp dụng **cooldown 60 giây** giữa các lần gửi; vô hiệu hóa toàn bộ OTP cũ trước khi tạo OTP mới.

```mermaid
sequenceDiagram
    actor User as Khách hàng
    participant Web as Web Portal
    participant Auth as AuthService (Identity)
    participant Mail as Email / SMTP
    participant Bank as BankingEventListener

    User->>Web: Nhập thông tin đăng ký
    Web->>Auth: POST /api/v1/auth/register
    Auth-->>User: Status: PENDING_VERIFICATION (Chưa cấp JWT)
    Auth-)Mail: EmailVerificationRequestedEvent (OTP 6 số, hạn 15p)
    User->>Web: Nhập mã OTP 6 số
    Web->>Auth: POST /api/v1/auth/verify-email
    Auth->>Auth: Kích hoạt user (ACTIVE, email_verified=true)
    Auth-)Bank: UserRegisteredEvent (AFTER_COMMIT)
    Bank->>Bank: Tự động tạo Tài khoản thanh toán mặc định
    Auth-->>Web: Kích hoạt thành công -> Chuyển về Đăng nhập
```

#### Quy trình Đăng nhập & Quản lý Phiên (JWT + Refresh Token)
* **Đăng nhập (`POST /api/v1/auth/login`):** Cho phép đăng nhập bằng `username`, `email` hoặc `phone` (trường `identifier`). Chặn đăng nhập nếu tài khoản chưa xác thực email (`PENDING_VERIFICATION`) hoặc bị khóa (`LOCKED` / `SUSPENDED`).
* **Cơ chế Token:** Access Token sống **15 phút**, Refresh Token sống **7 ngày** (lưu DB kèm `User-Agent`).
* **Single-flight Refresh trên Web Portal (`axiosClient.ts`):** Khi API trả về `401`, frontend tự động xếp hàng các request đồng thời, gọi `POST /api/v1/auth/refresh` một lần duy nhất để lấy token mới rồi tự động thực thi lại các request đang chờ.

---

### 3.2. Nghiệp vụ Phân quyền RBAC & Quản trị viên (`AdminUserService`)

Hệ thống định nghĩa 4 vai trò (`Role`):
* `CUSTOMER`: Khách hàng sử dụng dịch vụ ngân hàng.
* `AGENT`: Chuyên viên hỗ trợ khách hàng theo đội chuyên trách.
* `TEAM_LEAD`: Trưởng nhóm giám sát và phê duyệt ca khẩn cấp (Maker-Checker).
* `ADMIN`: Quản trị viên hệ thống (tài khoản mặc định được seed tự động bởi `IdentityDataSeeder`).

**Các quy tắc nghiệp vụ chặt chẽ khi Admin phân quyền (`PATCH /api/v1/admin/users/{userId}/role`):**
1. **Chống tự hạ quyền:** Admin không được phép tự đổi vai trò của chính mình xuống thấp hơn `ADMIN`.
2. **Phân đội bắt buộc:** Khi nâng/chuyển quyền sang `AGENT` hoặc `TEAM_LEAD`, bắt buộc phải gán vào đúng **1 trong 6 đội chuyên trách**:
   * `An ninh và gian lận`
   * `Chuyển tiền và tra soát`
   * `Thẻ và thanh toán`
   * `Ngân hàng số`
   * `Tài khoản`
   * `Chăm sóc chung`
3. **Thu hồi phiên tức thì:** Ngay khi đổi vai trò của một user, toàn bộ Refresh Token của user đó bị thu hồi (`revokeAllByUserId`) để ép đăng nhập lại theo quyền mới.

---

### 3.3. Nghiệp vụ Core Banking (`banking`)

#### A. Tài khoản thanh toán (`AccountService`, `AccountController`)
* `GET /api/v1/banking/accounts`: Trả về danh sách tài khoản thuộc user đang đăng nhập. Nếu user có vai trò `CUSTOMER` nhưng chưa có tài khoản (phòng hờ sự cố listener), hệ thống tự động cấp phát ngay lập tức.
* `GET /api/v1/banking/accounts/{id}`: Kiểm tra chặt chẽ quyền sở hữu (`account.getUserId().equals(userId)`).

#### B. Chuyển tiền & Chính sách QĐ 2345 (`TransferService`, `BiometricLimitPolicy`, `FeePolicy`)
Quy trình `POST /api/v1/banking/transfers` thực hiện tuần tự các bước kiểm soát rủi ro:
1. **Khóa bi quan (Pessimistic Write Lock):** Gọi `findByIdForUpdate` trên tài khoản nguồn để chống Race Condition / chi tiêu trùng lặp khi có nhiều giao dịch đồng thời.
2. **Tuân thủ Quyết định 2345/QĐ-NHNN (`BiometricLimitPolicy`):**
   * Số tiền chuyển không được vượt quá `daily_limit` của tài khoản.
   * Nếu giao dịch **$\ge 10.000.000\text{ ₫}$**: bắt buộc `kycBiometricVerified == true` **và** `authMethod == BIOMETRIC` (FaceID/Vân tay). Nếu dùng `OTP` hoặc `PIN` cho mức tiền này sẽ bị từ chối.
3. **Tính phí giao dịch (`FeePolicy`):**
   * Hạng `Mauve Premier` hoặc `VIP`: **Miễn phí 100%** mọi kênh.
   * Kênh `INTERNAL` (nội bộ 7BANK) hoặc `QR_PAYMENT`: **Miễn phí (0 ₫)**.
   * Kênh `NAPAS_247` (liên ngân hàng): Phí **`2.200 ₫`** đối với hạng thường.
4. **Hạch toán nội bộ:** Nếu `toBankCode` là `7BANK` hoặc mã BIN `970403`, hệ thống khóa bi quan luôn tài khoản đích (`findByAccountNumberForUpdate`), kiểm tra không trùng tài khoản nguồn, thực hiện trừ tiền nguồn và cộng tiền đích trong cùng 1 transaction DB.
5. **Lưu vết & Phát sự kiện:** Sinh mã tham chiếu `TRF...`, lưu `banking.transactions` và phát `TransactionCompletedEvent`.

#### C. Quản lý Thẻ (`CardService`, `CardController`)
* **Phát hành thẻ (`POST /api/v1/banking/cards/issue`):**
  * Thẻ `DEBIT`: Đầu số `9704 03** **** XXXX`, hạn 5 năm.
  * Thẻ `CREDIT`: Đầu số `4111 22** **** XXXX`, hạn 3 năm, hạn mức tín dụng mặc định `50.000.000 ₫`.
  * Hỗ trợ thẻ ảo (`isVirtual = true/false`) và mã hóa PIN bằng BCrypt.
* **Vòng đời thẻ:** Khóa tạm thời (`/{id}/lock`), Mở khóa (`/{id}/unlock`), Báo mất vĩnh viễn (`/{id}/report-lost`). Mọi thay đổi trạng thái đều phát `CardStatusChangedEvent`.

#### D. Tiết kiệm trực tuyến (`SavingsService`, `SavingsController`)
* **Mở sổ (`POST /api/v1/banking/savings/open`):** Tối thiểu **`1.000.000 ₫`**, khóa bi quan tài khoản nguồn để trừ tiền gốc. Bảng lãi suất niêm yết theo kỳ hạn:
  * 1 tháng: `3.0%/năm` | 3 tháng: `3.5%/năm` | 6 tháng: `5.0%/năm` | 12 tháng: `5.8%/năm` | 24 tháng: `6.2%/năm` | Khác: `2.0%/năm`.
* **Tất toán (`POST /api/v1/banking/savings/{id}/settle`):** Tính lãi đơn theo công thức $\text{Tiền lãi} = \frac{\text{Gốc} \times \text{Lãi suất} \times \text{Số tháng}}{12}$, sau đó cộng cả gốc + lãi về lại tài khoản nguồn.

#### E. Khoản vay (`LoanService`, `LoanController`)
* Backend đã có sẵn API `GET /api/v1/banking/loans` và `POST /api/v1/banking/loans/apply`:
  * Yêu cầu thu nhập hàng tháng tối thiểu **`5.000.000 ₫`**.
  * Lãi suất cố định theo loại vay: `MORTGAGE` (`7.5%`), `AUTO` (`8.5%`), `CONSUMER` (`12.0%`), `UNSECURED` (`15.0%`).
  * Hồ sơ tạo mới mang trạng thái `PENDING`. *(Chức năng này hiện chưa được nối giao diện trên `web-portal`).*

---

## 4. Ma Trận Chức Năng Thực Tế vs Giao Diện Chờ (Placeholder)

Bảng dưới đây giúp phân biệt rõ phần nào đã chạy dữ liệu thật từ PostgreSQL và phần nào mới dừng ở giao diện khung/dữ liệu giả lập:

| Phân hệ / Màn hình | Đường dẫn (`web-portal`) | Trạng thái kết nối | Ghi chú chi tiết |
| :--- | :--- | :--- | :--- |
| **Đăng nhập / Đăng ký / OTP** | `/login`, `/register`, `/verify-email` | ✅ **API Thật** | Kết nối trực tiếp `AuthController`, gửi OTP qua SMTP, tự động refresh token. |
| **Quản lý Người dùng (Admin)** | `/admin/users` | ✅ **API Thật** | Phân trang, tìm kiếm, lọc vai trò, đổi Role & gán Đội chuyên trách. |
| **Tổng quan Ngân hàng (Customer)** | `/customer/dashboard` | ✅ **API Thật** | Xem số dư thực, Chuyển tiền 24/7, Mở sổ tiết kiệm, Phát hành & Khóa/Mở khóa thẻ, Lịch sử giao dịch. |
| **Hồ sơ Vay (Customer)** | *(Chưa có trên Web)* | ⚠️ **Mới có Backend** | Backend đã có `LoanController`, cần bổ sung form & danh sách trên `web-portal` nếu cần dùng. |
| **Trợ lý AI Chatbot** | `ChatbotWidget` (góc dưới phải) | 🟡 **UI Placeholder** | Giao diện khung chat đã có; phản hồi hiện tại là câu mẫu tĩnh chờ `ai_service` ở Phần 3. |
| **Hàng đợi Ticket (Agent)** | `/agent/tickets` | 🟡 **UI Placeholder** | Đã có bộ lọc `P1-P4` và hiển thị tên đội của Agent; đang chờ Module Ticket ở Phần 3. |
| **Bàn duyệt Maker-Checker (Lead)** | `/lead/approvals` | 🟡 **UI Placeholder** | Các chỉ số SLA hiện đang là số liệu mẫu tĩnh; đang chờ Module Ticket ở Phần 3. |
| **Mobile App (`frontend/`)** | App Expo React Native | 🟡 **Mock Data** | Đầy đủ màn hình UI nhưng đang đọc từ `src/data/mock*.ts`, chưa gọi API backend. |

---

## 5. Tài Khoản Kiểm Thử & Dữ Liệu Khởi Tạo (Seed Data)

Khi khởi chạy Backend lần đầu (`IdentityDataSeeder` và `BankingDataSeeder`):
* **Admin mặc định (do hệ thống seed):** `admin` / `7BankAdmin@2026` *(lưu ý: trong DB hiện tại đang test có thể tồn tại các tài khoản đã tạo như `admin1` / `customer1` / `khangkk` tùy dữ liệu volume PostgreSQL hiện hành)*.
* **Dữ liệu mẫu của `customer1` (nếu tồn tại trong DB):** `BankingDataSeeder` tự động tạo 1 tài khoản thanh toán `1029384756` (`50.000.000 VND`, hạn mức `100.000.000 VND`), 1 thẻ Debit vật lý, 1 thẻ Credit ảo (`hạn mức 100.000.000 VND`) và 1 sổ tiết kiệm (`100.000.000 VND`).

---

## 6. Đề Xuất Các Bước Tiếp Theo

1. **Đồng bộ Git Branch:** Merge nhánh `web-portal` vào `main` (hoặc tiếp tục phát triển trên `web-portal`) để tránh thất lạc code giữa các phiên làm việc.
2. **Hoàn thiện nốt Phần 2 (nếu cần):** Nối giao diện **Khoản vay (`LoanController`)** và **Tất toán sổ tiết kiệm (`settleSavings`)** lên `CustomerDashboardPage.tsx`.
3. **Triển khai Phần 3 (Support Ticket & AI Service):**
   * Xây dựng module `support` (Ticket P1–P4, SLA, Maker-Checker giữa `AGENT` và `TEAM_LEAD`, sử dụng `BankingSupportContract` để tra cứu nhanh thông tin tài khoản/giao dịch).
   * Phát triển `ai_service/` để kết nối `ChatbotWidget` với luồng AI Handover sang hàng đợi Ticket của `AGENT`.

