# CTIC CMP — Start here

Current development entrypoint: [AGENTS.md](AGENTS.md), the bounded current section of [AI_context.md](AI_context.md), and [Harness](harness/README.md). Verify both existing PR refs and exact evidence; load only applicable sections of the historical full mandate. Latest owner constraints prohibit new branches, Codex Cloud, main merge and production. For local UAT retain the last accepted [Business Activation handover](handover/business-activation/README.md), not legacy DEMO or SQL recovery. Runtime pins remain unchanged.

---

## Historical instructions below (not current Codex or SQL setup authority)

# CTIC CMP — Business Activation

**Cài mới UAT:** [Business Activation handover](handover/business-activation/README.md) pins the seven accepted runtime CI gates. Do not use legacy DEMO setup or restore old SQL. Private owner-approved sources and manual UAT are still required.

---

# CTIC CMP — chọn đúng bộ cài

**Cài mới local UAT sau khi đã xóa SQL:** dùng [R10.2 handover](handover/r10.2/README.md), không dùng launcher DEMO hoặc khôi phục SQL cũ. Bộ handover khóa cặp SHA đã kiểm thử và kiểm tra đủ sáu cổng CI trước khi cài.

---

# Mở CMP DEMO

## Sử dụng

1. Đăng nhập Windows bằng tài khoản đã được cấp quyền đọc dữ liệu DEMO trên máy.
2. Nhấp đúp **CMP DEMO** trên Desktop. Trình khởi động sẽ kiểm tra cấu hình và SQL, dùng lại tiến trình hợp lệ hoặc khởi động runtime-only, rồi mở trình duyệt.
3. Nhấp đúp **CMP - Tài khoản DEMO** để chọn tài khoản. Cửa sổ chỉ hiện tên đăng nhập; chọn tài khoản rồi bấm **Chép mật khẩu** để chép mật khẩu vào clipboard.

## Nếu không mở được

- Thông báo không đọc được dữ liệu DEMO nghĩa là phiên Windows hiện tại chưa có quyền đọc tệp DEMO được bảo vệ. Hãy dùng tài khoản Windows đã được cấp quyền; không nới quyền cho `Users` hoặc `Everyone`.
- Lỗi kiểm tra SQL hoặc dịch vụ nghĩa là launcher đã dừng trước khi tạo hoặc sửa dữ liệu. Không chạy Gate A, migration hay seed để khắc phục lỗi mở ứng dụng.
- Không gửi mật khẩu, connection string, token hoặc ảnh chứa các giá trị này qua log hay GitHub.

CMP DEMO dùng dữ liệu sandbox và không phát hành chứng chỉ có hiệu lực pháp lý.
