# Kế hoạch tự động hóa changelog và deploy

## Context

Repo đã có UI đọc changelog từ Firestore (`src/services/changelogService.ts`), schema `ChangelogDocument`, rules chỉ cho client đọc bản ghi đã publish, và script `npm run deploy` chỉ build rồi chạy Firebase deploy. File `docs/changelogs-0.1.json` hiện mới là dữ liệu thủ công; Firebase CLI không tự đẩy JSON trong `docs/` vào Firestore. Mục tiêu là biến changelog thành điều kiện bắt buộc của mỗi lần phát hành: trước deploy phải có đúng một outcome `changelogs-x.x.x.json` hợp lệ, sau đó deploy phải upload document tương ứng vào `changelogs/{version}` bằng quyền server/admin.

## Approach

1. **Chuẩn hóa nguồn changelog và version**
   - Giữ các file phát hành tại `docs/changelogs-<semver>.json`, bắt đầu bằng cách đổi file 0.1 hiện có về format chuẩn.
   - Validate tên file, version trong JSON và document ID phải trùng nhau; validate `title`, `summary`, `changes[]`, `published`, và `releasedAt` ISO-8601.
   - Chuyển ISO date thành Firestore `Timestamp` trong script upload, không đưa Firebase SDK admin vào bundle frontend.

2. **Tạo script upload an toàn**
   - Thêm script Node trong `scripts/` (ví dụ `publish-changelog.mjs`) dùng Firebase Admin SDK hoặc REST-compatible server credential để đọc file changelog, validate, rồi ghi/upsert `changelogs/{version}`.
   - Credential chỉ lấy từ biến môi trường/ADC (`GOOGLE_APPLICATION_CREDENTIALS` hoặc môi trường CI), không commit service-account JSON và không dùng biến `VITE_*`.
   - Hỗ trợ tham số version/file rõ ràng; khi chạy deploy tự động chọn file outcome duy nhất cho version phát hành. Ghi log ngắn gọn và fail non-zero nếu thiếu file, có nhiều file candidate, sai schema, thiếu credential, hoặc upload lỗi.
   - Dùng upsert có kiểm soát để deploy lặp lại không tạo bản ghi trùng; không tự đặt `published=true` nếu file chưa khai báo rõ ràng.

3. **Đặt changelog gate vào pipeline deploy**
   - Thêm script validation riêng (có thể tái sử dụng module validator của uploader) và script publish vào `package.json`.
   - Đổi `deploy` thành chuỗi: validate outcome → build/test cần thiết → upload changelog → Firebase deploy hosting/database/firestore. Chọn thứ tự upload ngay trước Firebase deploy để không publish changelog nếu build thất bại.
   - Giữ lệnh deploy rules/indexes riêng cho trường hợp không phát hành UI; tài liệu hóa rõ lệnh release chính và cách truyền version.
   - Tránh dùng lifecycle hook dễ gây upload ngoài ý muốn khi chạy `npm install`; gate chỉ được kích hoạt bởi release/deploy.

4. **Kiểm thử và tài liệu**
   - Thêm unit tests cho parsing/version matching, schema validation, date conversion và lựa chọn file; mock Admin SDK để test không cần Firebase thật.
   - Cập nhật README và tài liệu vận hành với quy trình: tạo outcome file sau task, thiết lập credential local/CI, chạy deploy, rollback/sửa changelog bằng cùng version.
   - Cập nhật `.gitignore`/hướng dẫn secrets nếu cần; kiểm tra rules hiện tại tiếp tục chặn client write.

## Critical files

- Sửa: `Chess-Game/package.json`, `Chess-Game/docs/changelogs-0.1.json`, `Chess-Game/README.md`.
- Tạo: `Chess-Game/scripts/publish-changelog.mjs` và module validator dùng chung nếu cần; test tương ứng trong `Chess-Game/scripts/*.test.*` hoặc `src/**/*.test.*` theo convention hiện có.
- Không sửa quyền client thành write trong `firestore.rules`; upload phải đi qua server credential.

## Verification

- Chạy validator với: file hợp lệ, sai semver, tên file lệch version, thiếu field, `releasedAt` sai format, và nhiều outcome files.
- Chạy `npm test`, `npm run lint`, `npm run build`.
- Chạy publish trong Firebase Emulator hoặc project staging với credential được cấp riêng; xác nhận document `changelogs/{version}` có `releasedAt` là Firestore Timestamp và UI đọc được.
- Chạy deploy không có outcome file để xác nhận bị chặn trước Firebase deploy; chạy deploy hợp lệ để xác nhận upload chỉ xảy ra sau build thành công.
- Kiểm tra git diff không chứa service-account key hay secret và frontend bundle không chứa Admin SDK.
