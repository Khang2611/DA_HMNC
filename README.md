# 7 Digital Banking & AI Helpdesk

Hệ thống ngân hàng số **7 Bank** tích hợp nền tảng hỗ trợ khách hàng thông minh (**AI Helpdesk**) theo kiến trúc tách biệt dữ liệu lõi ngân hàng và dịch vụ AI phi trạng thái (stateless), đi kèm ứng dụng di động cho khách hàng và cổng quản trị cho nhân viên hỗ trợ.

## Mục lục
- [Tính năng chính](#tính-năng-chính)
- [Kiến trúc hệ thống & Công nghệ](#kiến-trúc-hệ-thống--công-nghệ)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Yêu cầu hệ thống](#yêu-cầu-hệ-thống)
- [Cấu hình môi trường](#cấu-hình-môi-trường)
- [Cài đặt & Khởi chạy](#cài-đặt--khởi-chạy)
- [Tài khoản mẫu](#tài-khoản-mẫu)
- [Kiểm thử (Testing)](#kiểm-thử-testing)

---

## Tính năng chính

- **Định danh & Bảo mật (`identity`)**: Đăng ký, đăng nhập, xác thực JWT (Access/Refresh Token), xác thực OTP qua email.
- **Nghiệp vụ ngân hàng (`banking`)**: Quản lý tài khoản, giao dịch và thông báo (`NotificationController`).
- **Hỗ trợ khách hàng & PII Vault (`support`)**: Quản lý ticket hỗ trợ, che/bảo vệ dữ liệu nhạy cảm (PII Masking & Vault) trước khi chuyển tiếp sang AI Service.
- **AI Helpdesk Service (`AIService`)**:
  - **S1–S3 Triage (`/v1/triage`)**: Guardrail, che dữ liệu cá nhân (PII Masking), phân loại yêu cầu bằng Hard Rules + PhoBERT / TF-IDF và cổng kiểm soát độ tin cậy.
  - **S4 Answer (`/v1/answer`)**: Trả lời tự động dựa trên Hybrid RAG / BM25 có kiểm chứng số liệu hoặc hướng dẫn tự phục vụ 3 bước.
  - **S5 Handover (`/v1/handover`)**: Đóng gói hồ sơ bàn giao cho nhân viên gồm Triage Card, Top-3 ticket tương tự và bản nháp phản hồi.
  - **KB Reindex (`/v1/kb/reindex`)**: Cập nhật chỉ mục cơ sở tri thức.
- **Ứng dụng khách hàng (`frontend`)**: Ứng dụng đa nền tảng (Android / iOS / Web) viết bằng React Native & Expo.
- **Cổng nhân viên (`web-portal`)**: Giao diện web dành cho `ADMIN`, `AGENT`, `TEAM_LEAD` xử lý ticket và bàn giao từ AI.

---

## Kiến trúc hệ thống & Công nghệ

| Thành phần | Công nghệ chính | Vai trò |
| :--- | :--- | :--- |
| **Backend** | Java 21, Spring Boot 3.3.5, Spring Modulith 1.2.4, Spring Security (JWT), Spring Data JPA, Flyway, SpringDoc OpenAPI | Modular Monolith (`identity`, `banking`, `support`, `shared`), kết nối PostgreSQL |
| **AI Service** | Python, FastAPI 0.116.1, Pydantic, Scikit-learn, (tùy chọn PyTorch / Transformers / ONNX Runtime / Underthesea) | Dịch vụ AI phi trạng thái, **không** truy cập trực tiếp Core Banking DB, bảo vệ bằng `X-Internal-Api-Key` |
| **Mobile App** | React Native 0.88.1, Expo ~58.0, React 19.3, TypeScript | Ứng dụng dành cho khách hàng |
| **Web Portal** | React 18.3, Vite 6.1, TypeScript 5.7, Tailwind CSS 3.4, React Router 6, Axios | Cổng quản trị và xử lý ticket cho nhân viên |
| **Database & Mail** | PostgreSQL 16 Alpine, Mailpit | Lưu trữ dữ liệu & giả lập SMTP server để kiểm tra OTP cục bộ |

---

## Cấu trúc thư mục

```text
DA_HMNC/
├── backend/                 # Spring Boot Modular Monolith API
│   ├── src/main/java/com/vinatrust/bank/
│   │   ├── banking/         # Nghiệp vụ ngân hàng & thông báo
│   │   ├── identity/        # Xác thực, phân quyền, OTP
│   │   ├── support/         # Quản lý ticket & PII Vault
│   │   └── shared/          # Cấu hình dùng chung (CORS, Security...)
│   ├── Dockerfile
│   └── pom.xml
├── AIService/               # Python FastAPI AI Helpdesk Service
│   ├── app/
│   │   ├── core/            # Cấu hình hệ thống
│   │   ├── schemas/         # Hợp đồng dữ liệu (request/response)
│   │   ├── services/        # Triage, Answer (RAG/BM25), Handover
│   │   └── main.py          # Khởi tạo FastAPI & endpoints
│   ├── artifacts/           # Model & index đã đóng gói (phobert_triage, hybrid_rag)
│   ├── data/                # Dữ liệu tri thức đã xử lý
│   ├── experiments/         # Script đánh giá mô hình (eval_baseline, eval_stage1)
│   ├── scripts/             # Tiện ích (vd: export_phobert_onnx.py)
│   ├── tests/               # Test pipeline & integration
│   ├── Dockerfile
│   ├── openapi.yaml
│   ├── requirements.txt     # Chế độ Lite (TF-IDF + BM25, tiết kiệm RAM)
│   ├── requirements-onnx.txt# Chế độ ONNX Runtime
│   └── requirements-ml.txt  # Chế độ Full ML (PyTorch + PhoBERT + Sentence-Transformers)
├── frontend/                # Ứng dụng khách hàng (React Native / Expo)
│   ├── src/
│   ├── android/
│   ├── app.json
│   └── package.json
├── web-portal/              # Cổng nhân viên hỗ trợ (React / Vite / Tailwind)
│   ├── src/
│   ├── vite.config.ts       # Chạy mặc định ở port 5174
│   └── package.json
├── train/                   # Script huấn luyện mô hình
│   └── train_phobert_colab.py
├── docker-compose.yml       # Khởi chạy Postgres, Backend, AI Service, Mailpit
└── .env.example             # Mẫu biến môi trường
```

---

## Yêu cầu hệ thống

- **Docker & Docker Compose** (khuyến nghị để chạy nhanh Backend, PostgreSQL, AI Service và Mailpit).
- Nếu chạy local không dùng Docker:
  - **Java 21** & **Maven** (cho `backend`)
  - **Python 3.10+** (cho `AIService`)
  - **Node.js 18+** & **npm** (cho `frontend` và `web-portal`)
  - **PostgreSQL 16**

---

## Cấu hình môi trường

1. Sao chép file mẫu `.env.example` thành `.env` ở thư mục gốc:
   ```bash
   cp .env.example .env
   ```
2. Cập nhật các biến quan trọng trong `.env` (không commit file `.env` lên Git):
   - **Database**: `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `DB_PORT`
   - **Backend & JWT**: `SERVER_PORT` (mặc định `8080`), `JWT_SECRET`, `JWT_ACCESS_EXPIRATION`, `JWT_REFRESH_EXPIRATION`
   - **Email OTP**: Mặc định dùng `mailpit` (`MAIL_HOST=mailpit`, `MAIL_PORT=1025`). Có thể đổi sang Gmail SMTP khi cần gửi mail thật.
   - **AI Service & Bảo mật nội bộ**:
     - `AI_INTERNAL_API_KEY`: Khóa xác thực giao tiếp giữa `backend` và `AIService`.
     - `SUPPORT_VAULT_SECRET`: Khóa mã hóa PII Vault phía `backend`.
     - `AI_REQUIREMENTS_FILE`:
       - `requirements.txt` + `AI_TRIAGE_BACKEND=tfidf` + `AI_RAG_BACKEND=bm25`: Chế độ **Lite**.
       - `requirements.onnx.txt` + `AI_TRIAGE_BACKEND=phobert` + `AI_RAG_BACKEND=bm25`: Chế độ **Nâng cấp cho máy yếu**.
       - `requirements-ml.txt` + `AI_TRIAGE_BACKEND=auto` + `AI_RAG_BACKEND=auto`: Chế độ **Full ML** (Demo / GPU / >8GB RAM).

---
3. Trước khi chạy dự án hãy tải phần mô hình sau đó giải nén ra và đưa vào trong thư mục AIService. Link tải: https://drive.google.com/file/d/16HxQL3mLvoKfH_mzoMJZl5-na9KGvel-/view?usp=sharing
## Cài đặt & Khởi chạy

### Cách 1: Chạy hạ tầng lõi bằng Docker Compose (PostgreSQL, Backend, AI Service, Mailpit)

```bash
docker compose up -d --build
```

Sau khi khởi chạy thành công:
- **Backend API**: `http://localhost:8080`
- **Swagger UI (Backend)**: `http://localhost:8080/swagger-ui.html`
- **Mailpit Web UI** (xem email OTP): `http://localhost:8025`
- **AI Service** (chạy nội bộ trong mạng Docker ở port `8000`, endpoint kiểm tra sức khỏe: `GET /health`)

### Cách 2: Chạy AI Service độc lập (Local Development)

```bash
cd AIService
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux/macOS: source .venv/bin/activate

# Chọn 1 trong 3 file requirements tùy cấu hình máy:
pip install -r requirements.txt        # Lite (TF-IDF + BM25)
# pip install -r requirements-onnx.txt # ONNX Runtime
# pip install -r requirements-ml.txt   # Full ML (PyTorch + Transformers)

uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- **AI Service Swagger Docs**: `http://localhost:8000/docs`

### Khởi chạy Web Portal (Cổng nhân viên)

```bash
cd web-portal
npm install
npm run dev
```
- Truy cập tại: `http://localhost:5174` (cấu hình trong `web-portal/vite.config.ts`).

### Khởi chạy Frontend (Mobile App - Expo)

```bash
cd frontend
npm install
npm start
```
Hoặc chạy trực tiếp theo nền tảng:
```bash
npm run android   # Chạy trên Android Emulator / thiết bị
npm run ios       # Chạy trên iOS Simulator
npm run web       # Chạy bản web
```

---

## Tài khoản mẫu

Hệ thống khởi tạo sẵn các tài khoản nhân viên cho **Web Portal** (cấu hình trong `.env.example`):

| Vai trò | Username | Email | Số điện thoại | Mật khẩu mặc định |
| :--- | :--- | :--- | :--- | :--- |
| **ADMIN** | `admin` | `admin@vinatrust.vn` | `0900000001` | `Admin@2026` |
| **AGENT** | `agent1` | `agent1@vinatrust.vn` | `0900000003` | `Agent@2026` |
| **TEAM_LEAD** | `lead1` | `lead1@vinatrust.vn` | `0900000004` | `Lead@2026` |

---

## Kiểm thử (Testing)

- **Backend**:
  ```bash
  cd backend
  mvn test
  ```
- **AI Service**:
  ```bash
  cd AIService
  pytest
  ```
- **Frontend (Mobile)**:
  ```bash
  cd frontend
  npm run lint
  npm run test:validation
  ```
- **Web Portal**:
  ```bash
  cd web-portal
  npm run build
  ```
