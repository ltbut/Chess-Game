## Quy tắc bắt buộc: Cập nhật changelog bản draft

Mỗi khi tôi yêu cầu thêm, sửa hoặc xóa bất kỳ nội dung/tính năng nào, bạn PHẢI tự động cập nhật file changelog bản draft ngay sau khi thay đổi xong, không cần tôi nhắc.

### Xác định file
- Định dạng tên: `changelogs-<phiên bản>-draft.md` (vd: `changelogs-0.2.1.0-draft.md`).
- Nếu đã có file draft: ghi tiếp vào file đó.
- Nếu có nhiều file draft, hoặc chưa có file nào: hỏi tôi số phiên bản, không tự đoán.
- Không sửa các file changelog đã phát hành (không có đuôi `-draft`).

### Cách ghi
Xếp mỗi thay đổi vào đúng nhóm:

# Changelog <phiên bản> (draft)

## Thêm mới
## Thay đổi
## Sửa lỗi
## Xóa bỏ

- Mỗi thay đổi là 1 dòng ngắn gọn: `- [Khu vực/tính năng] Mô tả thay đổi (YYYY-MM-DD)`
- Viết theo góc nhìn người dùng: thay đổi gì, ảnh hưởng gì; tránh chi tiết code không cần thiết.
- Nếu sửa tiếp một mục đã ghi trong bản draft: cập nhật dòng cũ, không tạo dòng trùng.
- Nếu hoàn tác một thay đổi: xóa hoặc chỉnh lại dòng tương ứng.
- Giữ nguyên các mục đã có, không ghi đè cả file.

### Phạm vi
- Không ghi changelog khi tôi chỉ hỏi, giải thích hoặc thảo luận mà không có thay đổi.
- Chỉ ghi những gì đã thực sự thay đổi. Nếu làm chưa xong hoặc bị lỗi, báo cho tôi thay vì ghi là đã hoàn thành.

### Sau khi làm xong
Cuối câu trả lời, cho tôi biết đã ghi dòng nào vào file nào.