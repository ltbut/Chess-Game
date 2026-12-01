# Plan: The Tower và The Charmer

## Context
Dự án đã có catalog cho `tower` và `charmer`, sprite metadata, `VariantState.transformed`, `VariantEngine` và luồng dùng card cho Abyss/Small Reinforcements/Major Conflict. Tuy nhiên hai card mới chỉ tồn tại ở mức dữ liệu; chưa có luật, state transition, validation, service action và UI targeting tương ứng.

Đã chốt luật nền:
- Cả hai card được dùng theo hai bước: lần đầu biến đổi quân của người chơi, các lần sau dùng skill.
- Biến đổi là vĩnh viễn đến hết ván; quân vẫn có thể bị bắt bình thường và trạng thái đặc biệt bị xóa khi bị bắt.
- Dùng skill tiêu tốn lượt, giống một nước đi; cooldown chỉ giảm sau các lượt bình thường/card-consuming của chủ sở hữu theo quy ước hiện tại.
- Tower: biến một Xe của mình; Tower đứng yên, nhưng vẫn được xem là Xe cho các quy tắc cờ/chiếu. Skill chọn và tiêu diệt một quân địch trong vùng 5x5 quanh Tower, cooldown 3 lượt.
- Charmer: biến một Tốt của mình thành quân đặc biệt có khả năng di chuyển như Vua (mỗi lượt một ô theo các hướng hợp lệ). Khi có quân địch cạnh Charmer, người chơi có thể bắt nó như một nước đi thường hoặc mở skill để điều khiển quân đó. Skill chọn một quân địch trong vùng 5x5 và cho quân đó thực hiện một nước đi hợp lệ của chính phe nó; cho phép bắt quân nhưng không được bắt Vua và không được tạo trạng thái tự chiếu cho phe bị điều khiển; cooldown 6 lượt.
- Khi click vào một quân đặc biệt của mình, UI mở một cửa sổ/sidebar context riêng cho quân đó. Panel hiển thị tên, mô tả, skill, cooldown còn lại, các mục tiêu hợp lệ và nút kích hoạt. Đây là component/pattern dùng chung cho các quân đặc biệt về sau, không gắn cứng vào Tower/Charmer.

## Approach

### 1. Chốt mô hình dữ liệu và invariant
Sửa [types/room.ts](Chess-Game/src/types/room.ts) và các type liên quan để `TransformedPiece` lưu đủ dữ liệu cần cho server/UI:
- `cardId`, `color`, và `baseRole` (`rook` hoặc `pawn`), tránh suy luận không an toàn từ FEN.
- Giữ key theo algebraic square như hiện tại; định nghĩa rõ rằng key phải được di chuyển khi quân di chuyển, và bị xóa khi quân bị bắt.
- Mở rộng card state/cooldown type nếu cần cho `tower` và `charmer`, nhưng vẫn giữ dữ liệu tương thích với RTDB cũ.
- Xác định invariant: mỗi quân chỉ được biến đổi một lần; không thể biến đổi Vua, quân đối phương, quân đã biến đổi hoặc ô có hole.

### 2. Mở rộng VariantEngine thành lớp luật thuần
Sửa [engine/VariantEngine.ts](Chess-Game/src/engine/VariantEngine.ts), không thay đổi `StandardEngine`:
- Khi tính legal moves, đọc `effects.transformed` theo square:
  - Tower không có nước đi thông thường (bị bất động, chỉ dùng skill).
  - Charmer di chuyển như một Vua: mỗi lượt một ô theo tám hướng hợp lệ (không hai ô, không bắt đôi). Khi đến lượt, nếu có quân địch cạnh Charmer thì nước bắt đó hợp lệ như một nước đi thường; người chơi cũng có thể chọn dùng skill thay vì di chuyển.
  - `baseRole` vẫn được dùng cho các đánh giá chiếu của quân đó; với Charmer khả năng chiếu được thay bằng khả năng di chuyển của Vua, còn Tower thì bất động.
  - Các quân thường không bị ảnh hưởng.
- Thêm `applyTransformation(color, cardId, square)` để kiểm tra target và trả về effects mới.
- Thêm helper xác định vùng 5x5 clipped theo biên bàn 8x8 quanh quân biến đổi.
- Thêm `applyTowerSkill(owner, towerSquare, targetSquare)`:
  - xác nhận Tower thuộc owner, còn trên bàn và target là quân địch không phải Vua;
  - target nằm trong vùng 5x5, không phải hole;
  - xóa quân target khỏi FEN, giữ turn/counters để service áp dụng việc đổi lượt;
  - xóa transformed entry nếu target là quân biến đổi.
- Thêm `applyCharmerSkill(owner, charmerSquare, victimSquare, victimDestination)`:
  - xác nhận Charmer và victim đúng phe;
  - victim nằm trong vùng 5x5 quanh Charmer;
  - dùng legal move chuẩn của victim side, không cho bắt Vua, không cho nước tự chiếu phe victim;
  - áp dụng nước đi bằng position/FEN mới, cập nhật vị trí transformed của victim nếu victim là quân đặc biệt;
  - không cho Charmer điều khiển chính quân Vua.
- Tách helper chuẩn hóa/copy transformed map và cập nhật vị trí khi một quân di chuyển hoặc bị bắt. Không encode các trạng thái này vào FEN.

### 3. Bổ sung card gates và service actions
Sửa [services/cardLogic.ts](Chess-Game/src/services/cardLogic.ts):
- Thêm `tower` và `charmer` vào `InGameCardId`.
- Thêm constants: `TOWER_CARD_ID`, `CHARMER_CARD_ID`, cooldown 3 và 6.
- `cardUnavailableReason` phân biệt hai phase:
  - chưa có transformed piece của card: cho phép action biến đổi;
  - đã có transformed piece: chỉ cho skill nếu cooldown bằng 0;
  - ngăn biến đổi lần hai nếu card đã có quân tương ứng;
  - vẫn áp dụng opening lock theo quy ước card hiện tại cho skill.
- Bổ sung helpers tìm transformed piece theo `cardId` và owner, cũng như kiểm tra target hợp lệ ở mức card state.
- Cooldown phải được trả về cùng metadata của quân đặc biệt để UI context panel dùng chung có thể hiển thị `Ready`, số lượt còn lại và trạng thái skill bị khóa.

Sửa [services/roomService.ts](Chess-Game/src/services/roomService.ts):
- Mở rộng `useCard` payload để phân biệt action `transform` và `skill`, đồng thời truyền target square/destination cho Charmer.
- Thực hiện validation lại hoàn toàn ở server/service bằng `VariantEngine`; UI chỉ là hướng dẫn.
- Transformation: ghi transformed state, đánh dấu card đã được kích hoạt nhưng không đánh dấu one-shot; tạo `RoomMove` loại card; flip turn vì action tiêu tốn lượt; tick cooldown theo quy ước.
- Tower skill: cập nhật FEN sau khi loại quân, transformed map, cooldown 3, lastMove/history, clock và turn; xử lý check/checkmate/stalemate sau action.
- Charmer skill: cập nhật FEN sau nước bị điều khiển, transformed map theo square mới, cooldown 6, history/clock/turn; tính outcome từ vị trí mới.
- Trong `playMove`, trước khi ghi state phải reconcile transformed map: xóa entry của quân bị bắt, đổi key khi quân đặc biệt di chuyển, và giữ `baseRole` tách khỏi role trong FEN.
- Duy trì atomic RTDB patch và các field đầy đủ như nhánh Small Reinforcements hiện tại.

### 4. Thiết kế UI targeting và context skill panel
Sửa [components/hud/CardPanel.tsx](Chess-Game/src/components/hud/CardPanel.tsx), [features/match/MatchScreen.tsx](Chess-Game/src/features/match/MatchScreen.tsx), [hooks/useGameSync.ts](Chess-Game/src/hooks/useGameSync.ts), đồng thời tạo component dùng chung như `SpecialPiecePanel`/`SpecialPiecePopover`:
- Khi người chơi click vào một transformed piece thuộc phe mình, board chuyển sang `selectedSpecialPiece` và mở sidebar/popover neo cạnh board hoặc khu vực card panel.
- Panel dùng model dữ liệu chung gồm: `square`, `cardId`, tên, sprite, mô tả, base role, skill label, cooldown hiện tại/tổng cooldown, `ready`, các target hợp lệ và trạng thái `transforming | ready | targeting | cooldown | unavailable`.
- Panel luôn hiển thị cooldown còn lại cho mọi quân đặc biệt, kể cả khi thêm card mới; không tạo UI riêng biệt chỉ cho Tower/Charmer.
- Nếu click quân đặc biệt cạnh quân địch, Charmer vẫn cho hai lựa chọn rõ ràng: `Move/Capture` bằng luật Vua hoặc `Use skill` để điều khiển quân đó. Skill không tự kích hoạt khi click target.
- Tower panel hiển thị `Cannot move` và chỉ có nút skill; Charmer panel hiển thị legal king-like moves và nút skill.
- Bổ sung phase `transform`/`skill` cho card chưa biến đổi và đã biến đổi. Phase transform vẫn là click card → click đúng Xe/Tốt của mình → confirm.
- Tower skill: từ panel chọn skill → chọn quân địch trong vùng 5x5 → confirm.
- Charmer skill: từ panel chọn skill → chọn quân địch trong vùng 5x5 → chọn destination legal của quân bị thôi miên → confirm.
- Khi panel mở, chỉ highlight các ô liên quan; click ô ngoài vùng/đổi quân sẽ hủy hoặc chuyển selection theo hành vi nhất quán.
- Cập nhật Board/Piece rendering để ưu tiên `transformedPieceImage` cho square có transformed entry; sau khi quân di chuyển/bị bắt phải render đúng state mới.
- Không cho click di chuyển thường với Tower; Charmer dùng `VariantEngine.getLegalGridMoves` với movement profile của Vua. CardPanel vẫn dùng cho chọn card trước khi biến đổi, còn context panel là luồng chính sau biến đổi.
- Đảm bảo panel responsive: sidebar desktop, bottom sheet/popover mobile, không che mất board và đóng được bằng Esc/click outside.

### 5. Test-first cho luật và tích hợp
Mở rộng [engine/VariantEngine.test.ts](Chess-Game/src/engine/VariantEngine.test.ts):
- Tower: chỉ biến Xe của mình; từ chối quân khác/đối phương/đã biến đổi/hole.
- Tower không đi như rook; vùng 5x5 tính đúng ở giữa, biên và góc.
- Tower skill tiêu diệt quân thường, từ chối Vua, từ chối ngoài vùng, và xóa transformed state nếu mục tiêu là quân đặc biệt.
- Charmer di chuyển đúng như Vua, bắt được quân địch cạnh bên bằng nước đi thường, nhưng không được đi vào ô bị chiếu.
- Charmer skill điều khiển được quân địch đi/bắt quân, không bắt Vua, không được tự chiếu; kiểm tra victim di chuyển kéo theo transformed key.
- Context panel mở đúng khi click transformed piece của mình, đóng/đổi selection đúng, hiển thị đúng cooldown và có lựa chọn Move/Capture vs Use skill.
- Kiểm tra panel có thể mở rộng cho card special mới mà không sửa contract UI cốt lõi.
- Kiểm tra interaction với holes, barrier, check và game over.

Mở rộng [services/cardLogic.test.ts](Chess-Game/src/services/cardLogic.test.ts), tạo test room service nếu pattern hiện tại phù hợp:
- gates trước/sau transformation, cooldown 3/6, turn consumption, used/history/clock patch.
- RTDB array/object normalization và stale transformed entries.

Cập nhật [cards/catalog.test.ts](Chess-Game/src/cards/catalog.test.ts) từ 6 lên 6 card hiện tại đã có catalog metadata, đồng thời kiểm tra mô tả/points/color/sprite không bị thay đổi ngoài chủ đích.

### 6. Tài sản và tài liệu
- Kiểm tra và bổ sung `public/assets/pieces/the-tower.png` và `the-charmer.png` theo convention [features/board/components/pieceImages.ts](Chess-Game/src/features/board/components/pieceImages.ts).
- Cập nhật tài liệu luật/card nếu có tài liệu GDD trong `docs/`, ghi rõ: biến đổi vĩnh viễn, action tiêu tốn lượt, vùng 5x5, không bắt Vua, cooldown và quy tắc capture.
- Cập nhật security/database validation nếu rules hiện tại whitelist card IDs hoặc cấu trúc board state.

## Verification
1. Chạy unit tests engine/card/service bằng `npm test` hoặc script Vitest trong [package.json](Chess-Game/package.json).
2. Chạy lint và typecheck/build; đặc biệt kiểm tra payload RTDB không chứa `undefined`.
3. Test thủ công card mode: chọn deck có Tower/Charmer, start game, transform đúng/sai, skill đúng/sai, capture quân transformed, reload room và xác nhận state khôi phục.
4. Kiểm tra hai client đồng bộ cùng FEN, `variantState.transformed`, cooldown, move history và sprite.
5. Kiểm tra edge cases: vùng 5x5 ở góc/biên, Tower/Charmer bị bắt, Charmer target đang bị barrier/hole ảnh hưởng, skill tạo check/checkmate/stalemate, và reconnect giữa transform với skill.
