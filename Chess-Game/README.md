# Chess-Game — Demo 0.1

Chess-Game là ứng dụng cờ vua online 1v1 chạy trên trình duyệt. Demo 0.1 giới thiệu nền tảng chơi cờ realtime và **Card Mode** với bộ 6 lá bài đầu tiên.

Ứng dụng được xây dựng theo hướng serverless:

- **React + TypeScript + Vite** cho giao diện.
- **Firebase Authentication** cho đăng nhập.
- **Firebase Realtime Database** cho phòng chơi, bàn cờ, đồng hồ và nước đi.
- **Cloud Firestore** cho hồ sơ người dùng và changelogs.
- Engine cờ vua chạy phía client và kiểm tra nước đi trước khi đồng bộ.

> Đây là bản Demo 0.1. Các phiên bản sau sẽ tiếp tục bổ sung, cân bằng và cập nhật thêm các lá bài.

## Tính năng trong Demo 0.1

### Chơi cờ online

- Đăng nhập bằng Google hoặc Facebook.
- Tạo phòng riêng và chia sẻ mã phòng.
- Tham gia phòng bằng mã phòng.
- Đồng bộ realtime giữa hai người chơi.
- Đồng hồ có thời gian ban đầu và increment.
- Lịch sử nước đi.
- Xử lý chiếu, chiếu hết, hòa, hết giờ và đầu hàng.
- Bàn cờ chuẩn được biểu diễn trên layout 10×10, với khu vực chơi 8×8 ở trung tâm.

### Card Mode

Demo 0.1 có 6 lá bài khởi đầu. Người chơi chọn bộ bài trước khi trận đấu bắt đầu.

| Lá bài | Màu | Điểm | Mô tả |
|---|---:|---:|---|
| **The Tower** | Vàng | 3 | Biến một Xe thành pháo đài đứng yên, có thể tiêu diệt quân địch trong phạm vi hiệu ứng. |
| **The Charmer** | Bạc | 3 | Biến một Tốt thành The Charmer và cho phép điều khiển một quân địch theo luật hiệu ứng. |
| **Small Reinforcements** | Xanh lá | 1 | Triệu hồi một Mã hoặc Tượng vào ô hợp lệ ở sân nhà khi thỏa điều kiện đồng hồ. |
| **The Abyss** | Xanh lam | 2 | Biến ba ô trống hợp lệ thành hố, không cho quân đi hoặc triệu hồi vào các ô đó. |
| **Redeployment** | Đồng | 2 | Sắp xếp lại các vị trí Xe, Mã và Tượng trên hàng sau; Vua và Hậu giữ nguyên. |
| **Major Conflict** | Tím | 5 | Tạo một vùng xung đột tạm thời giới hạn các quân không phải quân Hoàng gia. |

Bộ bài hiện tại được lưu trong [src/cards/catalog.ts](src/cards/catalog.ts). Mỗi bộ bài có tối đa 3 lá và không được chọn trùng màu.

### Changelogs

Lobby hiển thị lịch sử phát hành ở cuối trang. Changelog được lưu trong Cloud Firestore:

```text
changelogs/{version}
```

Demo 0.1 sử dụng outcome `docs/changelogs-0.1.0.json`; pipeline sẽ tạo document ID `0.1.0` trong Firestore và ghi lại 6 lá bài đầu tiên.

## Quick start

```bash
npm install
cp .env.example .env.local
```

Điền các biến Firebase trong `.env.local`, sau đó chạy:

```bash
npm run dev
```

Mở ứng dụng trên hai trình duyệt hoặc hai cửa sổ riêng, đăng nhập bằng hai tài khoản khác nhau, tạo phòng ở một cửa sổ và tham gia bằng mã phòng ở cửa sổ còn lại.

## Các biến môi trường

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_DATABASE_URL=
```

Không commit file `.env.local` hoặc thông tin bí mật Firebase vào repository.

## Commands

| Command | Mô tả |
|---|---|
| `npm run dev` | Chạy development server. |
| `npm run build` | Typecheck và build production. |
| `npm test` | Chạy toàn bộ test suite. |
| `npm run test:engine` | Chỉ chạy test của chess engine. |
| `npm run lint` | Kiểm tra lint. |
| `npm run generate:pieces` | Tạo lại sprite quân cờ. |
| `npm run emulators` | Chạy Firebase Realtime Database/Auth emulator. |
| `npm run validate:changelog` | Kiểm tra outcome changelog của phiên bản phát hành. | 
| `npm run publish:changelog` | Upload outcome changelog lên Firestore (cần credential server). | 
| `npm run deploy` | Validate changelog, build, upload changelog và deploy Hosting, Database và Firestore. |

## Kiến trúc realtime

```text
Browser A                  Firebase Realtime Database                 Browser B
┌──────────────┐           ┌────────────────────────┐           ┌──────────────┐
│ Chess Engine │ ──write─▶ │ /rooms/{roomId}        │ ──read─▶ │ Chess Engine │
│ kiểm tra đi  │           │ boardState, moves,     │           │ render bàn cờ│
│ nước         │           │ players, clocks, cards │           │ và trạng thái │
└──────────────┘           └────────────────────────┘           └──────────────┘
```

- Engine kiểm tra nước đi ở client trước khi ghi dữ liệu.
- `roomService` là lớp giao tiếp chính với Realtime Database.
- `useGameSync` đăng ký snapshot realtime và cập nhật màn hình trận đấu.
- Firebase Security Rules giới hạn người được ghi dữ liệu phòng và lượt đi.
- Firestore lưu hồ sơ người dùng và nội dung changelog phát hành.

## Cấu trúc thư mục chính

| Path | Vai trò |
|---|---|
| `src/engine/` | Luật cờ vua, trạng thái ván đấu và hình học bàn 10×10. |
| `src/cards/` | Catalog 6 lá bài Demo 0.1 và kiểm tra bộ bài. |
| `src/services/roomService.ts` | Tạo phòng, tham gia phòng, đồng bộ nước đi và trạng thái trận. |
| `src/services/changelogService.ts` | Đọc changelog từ Firestore theo từng trang 5 bản ghi. |
| `src/features/lobby/` | Lobby, chọn time control và hiển thị changelogs. |
| `src/features/match/` | Màn hình trận đấu, bàn cờ, đồng hồ và card tray. |
| `src/features/room/` | Tạo phòng, tham gia phòng và chọn bài. |
| `src/contexts/` | Authentication và user profile. |
| `src/types/` | Các kiểu dữ liệu dùng chung, room schema và changelog schema. |
| `public/assets/pieces/` | Sprite quân cờ và sprite quân đã biến đổi bởi card. |
| `firestore.rules` | Quyền truy cập Firestore. |
| `database.rules.json` | Quyền truy cập Realtime Database. |
| `docs/` | Tài liệu thiết kế, luật card và hướng dẫn vận hành. |

## Lộ trình cập nhật card

Bộ 6 lá bài hiện tại là **launch pool của Demo 0.1**, chưa phải danh sách cuối cùng. Các phiên bản tiếp theo có thể:

- Bổ sung thêm lá bài mới vào catalog.
- Bổ sung sprite và hiệu ứng riêng cho lá bài mới.
- Mở rộng luật card trong engine.
- Cân bằng lại điểm, cooldown và điều kiện sử dụng.
- Cập nhật card selection, deck validation và room schema khi cần.
- Ghi lại từng thay đổi trong changelog Firestore.

Khi thêm lá bài mới, cần cập nhật tối thiểu:

1. `src/cards/catalog.ts`.
2. Logic hiệu ứng và validation tương ứng trong engine.
3. UI card tile/card details.
4. Sprite trong `public/assets/pieces/` nếu cần.
5. Unit tests cho luật mới.
6. Changelog của phiên bản phát hành tiếp theo.

## Testing

Chạy toàn bộ test:

```bash
npm test
```

Chạy riêng test engine:

```bash
npm run test:engine
```

Test suite bao gồm luật di chuyển, nhập thành, bắt tốt qua đường, phong cấp, chiếu hết, hòa, replay nước đi và logic card.

Trước khi phát hành phiên bản mới nên kiểm tra:

```bash
npm run build
npm test
npm run lint
```

## Firebase deployment

Mỗi lần release phải tạo một outcome file theo đúng version, ví dụ `docs/changelogs-0.2.0.json`:

```json
{
  "version": "0.2.0",
  "title": "Card balance update",
  "summary": "Summary of this release.",
  "changes": ["Describe each completed task here."],
  "published": true,
  "releasedAt": "2026-08-01T00:00:00.000Z"
}
```

`version` trong JSON, tên file và `RELEASE_VERSION` phải trùng nhau. Version hỗ trợ dạng `0.1.1`, `0.1.1.2` hoặc có tiền tố `v`, ví dụ `v0.1.1.2`. Deploy sẽ fail nếu thiếu outcome file hoặc schema không hợp lệ.

Đặt credential service account **ngoài repository** rồi chạy deploy:

```bash
# Windows PowerShell
$env:RELEASE_VERSION="0.2.0"
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\chess-firebase-service-account.json"
npm run deploy
```

Pipeline thực hiện theo thứ tự: validate outcome → build → upload document `changelogs/{version}` bằng server credential → deploy Hosting, Realtime Database và Firestore rules/indexes. Client không được phép ghi changelog theo [firestore.rules](firestore.rules).

Chỉ deploy rules/indexes của Firestore (không upload changelog):

```bash
firebase deploy --only firestore
```

Trước khi deploy changelog mới, cần đảm bảo document có:

- `version` kiểu string semver (`x.y.z`), khớp tên file.
- `title` kiểu string.
- `summary` kiểu string.
- `changes` là array string không rỗng.
- `published` kiểu boolean.
- `releasedAt` là ISO-8601; script chuyển thành Firestore Timestamp.

Không commit service-account JSON hoặc đặt credential trong `VITE_*`; script upload chạy bằng Node và không được đưa vào frontend bundle.

## Giới hạn bảo mật

Client kiểm tra nước đi bằng chess engine, còn Firebase Rules kiểm tra người ghi dữ liệu và lượt đi. Đây là lớp bảo vệ chống lỗi và các client thông thường, không phải referee server tuyệt đối.

Một client bị chỉnh sửa có thể cố ghi trạng thái không hợp lệ nếu vượt qua được các điều kiện Rules. Muốn loại bỏ hoàn toàn khả năng này cần một server/referee đáng tin cậy, đi ngược với mục tiêu serverless của Demo 0.1.

## Licence

MIT
