# Super Personal App

Trang Welcome của ứng dụng cá nhân, dựng bằng React, TypeScript và Vite.

[Design system](design-system/MASTER.md) quy định màu sắc, kiểu chữ, bố cục và component dùng chung. Chọn **Design system** trên màn hình Welcome để mở trang xem token.

## Chạy local

Với Node.js 24 và npm, chạy các lệnh sau từ thư mục dự án.

```sh
npm ci
npm run dev
```

Để kiểm tra bản build và manifest PWA trên máy tính, mở URL localhost mà Vite in ra sau khi chạy:

```sh
npm run lint
npm run build
npm run preview
```

Bản build tĩnh nằm trong `dist/`. Khi thử cài trên điện thoại, hãy mở ứng dụng qua HTTPS và làm theo hướng dẫn trên trang Welcome. Địa chỉ IP nội mạng qua HTTP không đáp ứng yêu cầu cài đặt PWA của các trình duyệt yêu cầu secure context.
