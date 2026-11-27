# Super Personal · Design system

Super Personal là không gian quản lý cá nhân trên web và PWA. Giao diện lấy cảm hứng từ sự tối giản của Apple qua chữ hệ thống, khoảng trống rộng, góc bo mềm và phân cấp rõ. Xanh dương dịu là màu nhấn của giao diện. Biểu tượng ứng dụng dùng gradient xanh dương dịu với nét checklist sáng.

Từ màn hình Welcome, mở **Design system** để xem mẫu và giá trị token từ CSS ở chế độ sáng, tối hoặc theo thiết bị.

## Màu sắc

Khai báo dùng chung nằm trong [tokens.css](../src/styles/tokens.css). Dùng token theo vai trò để các màn hình tự đổi màu theo chế độ của thiết bị.

| Vai trò | Sáng | Tối | Mục đích |
| --- | --- | --- | --- |
| Canvas | `#F2F7FC` | `#101822` | Nền ứng dụng |
| Surface | `#FFFFFF` | `#161F2B` | Thẻ, khu vực nội dung |
| Text | `#243449` | `#EDF4FF` | Tiêu đề và nội dung chính |
| Text muted | `#4F6278` | `#AEBFD4` | Mô tả, nội dung hỗ trợ |
| Divider | `#DCE6F0` | `#2D3C4F` | Viền thẻ và đường phân cách |
| Control border | `#798CA1` | `#71869F` | Viền cần thiết để nhận diện trường nhập |
| Accent / On accent | `#38679D` / `#FFFFFF` | `#99BFEA` / `#112238` | Nền và chữ của nút chính |
| Accent soft / Accent text | `#E4EFFB` / `#315D90` | `#25394E` / `#B9D8FC` | Nền và chữ của nhãn, mục được chọn |
| Focus | `#38679D` | `#8FBAE6` | Viền khi điều hướng bằng bàn phím |
| Success soft / text | `#E5F4EC` / `#285D48` | `#1D3A31` / `#A6DFC3` | Trạng thái thành công |
| Warning soft / text | `#FFF1D9` / `#81530B` | `#48351E` / `#F8D39A` | Trạng thái cần chú ý |
| Danger soft / text | `#FBE9EB` / `#943F49` | `#472932` / `#FAC1C8` | Lỗi và hành động có hậu quả |

Chữ thường đạt tương phản tối thiểu 4,5:1. Viền nhận diện control và focus đạt tối thiểu 3:1 với nền kề. Dùng chữ hoặc biểu tượng có nhãn để phân biệt trạng thái. Cặp màu của nút chính và nhãn xanh lần lượt đạt 5,84:1 và 5,82:1 ở chế độ sáng, 8,39:1 và 8,06:1 ở chế độ tối.

## Chữ và bố cục

| Thành phần | Quy chuẩn |
| --- | --- |
| Tiêu đề màn hình | 36–56 px co giãn, đậm, line-height 1,12 |
| Tiêu đề nhóm | 20 px, đậm, line-height 1,25 |
| Nội dung | 16 px, line-height 1,55, font hệ thống hỗ trợ tiếng Việt |
| Nhãn gọn | 14 px, bán đậm |
| Khoảng cách | Thang 4, 8, 12, 16, 20, 24, 32, 40, 48 và 64 px |
| Bo góc | 12 px cho control, 24 px cho thẻ, bo tròn cho nhãn |
| Vùng nội dung | Tối đa 64 rem. Chừa lề tối thiểu 20 px trên màn hình nhỏ và tôn trọng safe area |
| Chuyển động | 160 ms cho phản hồi nhỏ, 220 ms cho chuyển trạng thái. Tôn trọng `prefers-reduced-motion` |

Bắt đầu với một cột và để nội dung quyết định khi nào cần thêm cột. Trang Welcome chuyển sang hai cột từ 52 rem. Cho phép văn bản xuống dòng khi người dùng tăng kích thước chữ.

## Component

[primitives.css](../src/styles/primitives.css) chứa các lớp dùng chung. Chọn thẻ HTML theo ý nghĩa nội dung rồi áp dụng lớp.

| Mẫu | Cách dùng |
| --- | --- |
| Thẻ nội dung | `.ds-surface` cho một nhóm nội dung như hướng dẫn cài đặt. Giữ bóng nhẹ và chỉ dùng một cấp nổi trong mỗi nhóm. |
| Tiêu đề | `.ds-display` cho tiêu đề màn hình và `.ds-heading` cho tiêu đề nhóm. Giữ thứ tự đề mục theo cấu trúc nội dung. |
| Mô tả | `.ds-muted` cho chữ hỗ trợ trên Canvas hoặc Surface. |
| Nhãn | `.ds-tag` cho nhãn ngắn dạng tĩnh, chẳng hạn tên nền tảng. |
| Nút và liên kết | Dùng HTML native. Mỗi ngữ cảnh có một hành động chính. Dùng Accent và On accent cho nút chính, với hover và pressed từ token tương ứng. Duy trì vùng chạm tối thiểu 44 × 44 px cho control. |
| Trường nhập | Đặt label hiển thị, dùng Control border, giữ chữ nhập từ 16 px và đặt thông báo lỗi cạnh trường. |
| Trạng thái | Dùng cặp màu theo ngữ nghĩa cùng mô tả ngắn. Khi tác vụ mất thời gian, hiển thị phản hồi tiến trình và ngăn gửi lặp. |

Trang Welcome là ví dụ sử dụng thực tế của thẻ, tiêu đề, chữ mô tả và nhãn. Khi thêm màn hình, dùng bộ token này và ghi quyết định riêng trong `design-system/pages/<tên-màn-hình>.md` nếu màn hình cần ngoại lệ.
