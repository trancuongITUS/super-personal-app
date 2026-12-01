# Super Personal App

Ứng dụng cá nhân dựng bằng React, TypeScript và Vite. Từ Welcome, chọn **Công việc** để mở Hôm nay. Lịch tháng cho phép chọn ngày, thêm việc và chỉnh riêng từng lượt. Nhóm, lịch lặp và các lượt đã gạch được lưu bằng IndexedDB trong trình duyệt trên thiết bị đang dùng.

Trong **Công việc**, mở thẻ **Việc lớn** để ghi tên và nhóm khi chưa chọn ngày. Kéo tay nắm cạnh tên việc rồi thả vào danh sách **Hôm nay**, danh sách của ngày đang chọn hoặc trực tiếp lên một ngày trong **Lịch tháng**. Kéo tay nắm trong danh sách ngày để đổi thứ tự, hoặc thả việc chưa hoàn thành lên thẻ **Việc lớn** để bỏ lịch. Với việc lặp, chỉ lượt được kéo sẽ chuyển về Việc lớn. Bấm ô đánh dấu để hoàn thành việc. Bộ lọc nhóm áp dụng cho cả lịch và thẻ.

Bấm tên công việc để mở **Chi tiết công việc**. Với việc một lần và Việc lớn, nhập tên việc con rồi nhấn Enter để thêm vào checklist. Khi mọi mục đã xong, bạn cần tick ô của việc cha để xác nhận hoàn thành. Thêm mục mới hoặc bỏ tick một mục sẽ mở lại cha. Việc quá hạn vẫn hiện trong **Còn từ hôm trước** cho đến khi cha được tick. Dùng menu **⋮** ở dòng đã xếp lịch để sửa hoặc xoá riêng lượt đó. Chọn **⋮ → Nhân bản** để tạo bản mới cùng tên, nhóm và danh sách việc con. Bạn có thể đổi tên và ngày trước khi lưu. Việc đã xếp lịch được nhân bản thành việc một lần, mặc định hôm nay. Bản sao của Việc lớn vẫn ở danh sách chưa xếp lịch. Mọi dấu hoàn thành đều được bỏ trong bản sao.

Mở **Gym → Giáo án tuần** để soạn buổi tập, đặt rep mục tiêu cho từng set và gán buổi cho từng ngày. Trong **Hôm nay**, nhập kg và rep bên cạnh kết quả lần gần nhất tập cùng buổi. **Xóa khỏi buổi này** chỉ áp dụng cho ngày đang tập. Chọn **Off tập** và nhập lý do nếu buổi chưa có số liệu, hoặc chọn **Hoàn thành** để chốt cả khi còn set trống. Khi đã chốt, buổi chỉ có thể xem lại. Trong **Lịch tháng**, chọn ngày để xem buổi dự kiến, buổi đang ghi, kết quả đã hoàn thành hoặc lý do nghỉ đột xuất. Với buổi chưa chốt, bạn có thể chọn **Off tập**, **Hoàn thành** hoặc **Xóa khỏi buổi này** ngay trên lịch. Thao tác chỉ áp dụng cho ngày đang chọn. Nhật ký giữ bản sao buổi theo ngày trên thiết bị bằng IndexedDB.

**Biểu đồ đi tập** trong **Gym → Lịch tháng** xếp các ngày theo từng cột tuần. Ô xanh là buổi đã hoàn thành hoặc có set đã ghi, ô đỏ là buổi đã chốt **Off tập**, ô vàng là ngày nghỉ theo giáo án tuần hiện tại, và ô xám là ngày chưa có kết quả. Chọn ngày trên lịch để xem trạng thái tương ứng dưới biểu đồ.

Mở **Cài đặt → Xuất bản sao JSON** để lưu cả Công việc và Gym. Bản sao v4 gồm việc đã xếp lịch, Việc lớn, checklist, giáo án tuần và nhật ký Gym theo ngày, kể cả buổi đang ghi và lý do nghỉ. Để nhập, chọn **Chọn tệp khôi phục**, kiểm tra số lượng rồi xác nhận thay thế. Với tệp v4, cả Công việc và Gym sẽ được thay bằng dữ liệu trong tệp, kể cả khi danh sách trống. Tệp v1–v3 chỉ thay thế Công việc. Tệp v1 không có Việc lớn, còn v1 và v2 không có checklist. Giao diện và mốc xuất gần nhất được lưu riêng trên mỗi thiết bị.

[Design system](design-system/MASTER.md) quy định màu sắc, kiểu chữ, bố cục và component dùng chung. Chọn **Design system** trên màn hình Welcome để mở trang xem token.

## Chạy local

Với Node.js 24 và npm, chạy các lệnh sau từ thư mục dự án.

```sh
npm ci
npm run dev
```

Để kiểm tra bản build và manifest PWA trên máy tính, mở URL localhost mà Vite in ra sau khi chạy:

```sh
node --experimental-strip-types --test tests/*.test.ts
npm run lint
npm run build
npm run preview
```

Bản build tĩnh nằm trong `dist/`. Khi thử cài trên điện thoại, hãy mở ứng dụng qua HTTPS và làm theo hướng dẫn trên trang Welcome. Địa chỉ IP nội mạng qua HTTP không đáp ứng yêu cầu cài đặt PWA của các trình duyệt yêu cầu secure context.

### Gym exercise illustrations

[Exercise data by RepDB (repdb.co)](https://repdb.co). The Gym exercise picker uses locally packaged illustrations from the [RepDB free dataset](https://github.com/RepDB/exercise-dataset) under its [Free Tier License](https://github.com/RepDB/exercise-dataset/blob/main/LICENSE-DATA.md). The GIFs alternate between the supplied start and peak poses. Plank uses the supplied hold illustration.
