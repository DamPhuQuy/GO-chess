# Cờ Vây

Chơi trên bàn 9×9 hoặc 19×19 với máy hoặc một người bạn. React hiển thị bàn cờ và cẩm nang tại `/docs`. NestJS kiểm tra nước đi, quản lý phiên đăng nhập và lưu ván vào SQLite.

## Chạy bằng Docker Compose

Từ thư mục gốc, chạy Docker Compose để khởi động Nginx, backend và KataGo bản CPU.

```sh
docker compose up --build -d
docker compose ps
```

Mở <http://localhost:8088>. Có thể đổi cổng web bằng `FRONTEND_PORT`. Giữ cổng backend 8080 khi dùng cấu hình Nginx đi kèm. Lần đầu chạy cần tải image và khởi động mô hình KataGo.

Dừng bằng `docker compose down`. Volume `backend_data` giữ tài khoản, phiên và lịch sử. Thêm `-v` sẽ xóa volume. Khi phục vụ qua tên miền, dùng HTTPS vì cookie đăng nhập của bản production có thuộc tính `Secure`.

## Phát triển tại máy

Cần Node.js 24 trở lên. Chạy mỗi nhóm lệnh trong một terminal từ thư mục gốc.

```sh
cd backend
npm ci
npm run dev
```

```sh
cd frontend
npm ci
npm run dev
```

Mở <http://127.0.0.1:5173>. Vite chuyển tiếp `/api` và yêu cầu JSON tới `/docs` về `http://127.0.0.1:8080`. Đổi địa chỉ bằng `BACKEND_ORIGIN`. Backend biên dịch bằng TypeScript khi mã nguồn thay đổi và lưu dữ liệu ở `backend/data/goban.sqlite` theo mặc định. Có thể đổi đường dẫn bằng `DATABASE_PATH`.

Để dùng KataGo khi phát triển, chạy `docker compose up -d katago` ở thư mục gốc. Backend gọi `KATAGO_API_URL` (mặc định `http://127.0.0.1:2718`). Khi chạy cả bộ bằng Compose, backend dùng `http://katago:2718`, có thể đổi bằng `DOCKER_KATAGO_URL`.

## Chơi và tiếp tục ván

- **Đấu với máy** có thể chơi ngay dưới dạng khách. Người chơi cầm Đen, máy cầm Trắng. Năm mức tương ứng tối đa 5, 20, 80, 250 hoặc 800 lượt tính mỗi nước. Tùy chỉnh cho phép 1–2.000 lượt. KataGo được yêu cầu tính trong tối đa 10 giây. Nếu quá hạn HTTP 12 giây, dịch vụ lỗi hoặc không có nước hợp lệ, giao diện báo máy dự phòng đã đi thay.
- **Đấu hai người** cần hai tài khoản riêng. Chọn *Người chơi*, đăng ký hoặc đăng nhập, tạo phòng rồi gửi mã mời 6 chữ số cho đối thủ. Với phòng riêng, gửi thêm mật khẩu. Đối thủ đăng nhập trên thiết bị hoặc hồ sơ trình duyệt khác và nhập mã vào *Mã phòng*. Chủ phòng cầm Đen và có thể hủy trước khi Trắng vào. Bàn cờ cập nhật mỗi 2 giây.
- **Lịch sử ván cờ** cho phép người đã đăng nhập tiếp tục ván hoặc xem kết quả, kể cả khi tham gia với tư cách Trắng. Ván khách chỉ lưu mã ván trong tab hiện tại. Chỉ chia sẻ mã mời của phòng hai người, vì ai có ID đầy đủ của ván khách đều có thể tiếp tục ván đó.
- **Luật chơi** gồm bắt quân, cấm tự sát và ko đơn giản. Hai lượt bỏ liên tiếp kết thúc ván. Điểm diện tích gồm quân trên bàn và vùng trống chỉ giáp một màu. Trắng được cộng 7,5 điểm komi. Chưa có bước đánh dấu nhóm chết cuối ván.

Khi nâng cấp, SQLite tự thêm bảng phiên và các cột cấu hình máy. Hãy đăng nhập lại bằng tài khoản cũ. Ván tùy chỉnh tạo trước bản cập nhật dùng 100 lượt nếu cơ sở dữ liệu cũ chưa lưu mức đã chọn.

## API chính

Các yêu cầu POST dùng `Content-Type: application/json`. Trình duyệt gửi cookie phiên cùng nguồn. Server xác định người chơi qua cookie, vì vậy không gửi `creatorId`, `playerId` hay `role` từ client.

| Đường dẫn | Chức năng |
|---|---|
| `GET /api/health` | Kiểm tra backend |
| `POST /api/users/register`, `POST /api/users/login` | Gửi `username` và `password` để nhận cookie HttpOnly có thời hạn 7 ngày. Mật khẩu tài khoản mới cần ít nhất 6 ký tự. Mật khẩu mới của tài khoản và phòng tối đa 72 byte UTF-8 |
| `GET /api/users/me`, `POST /api/users/logout` | Lấy hồ sơ hiện tại hoặc gửi `{}` để thu hồi phiên |
| `GET /api/users/{id}/games` | Xem các ván do mình tạo hoặc tham gia |
| `POST /api/games` | Gửi `{"boardSize":9}` để đấu máy hoặc `{"boardSize":19,"opponentType":"HUMAN","gameMode":"PUBLIC"}` để tạo phòng. Phòng `PRIVATE` cần thêm `password` |
| `POST /api/games/join` | Gửi `inviteCode` dạng chuỗi và `password` nếu là phòng riêng |
| `POST /api/games/{id}/cancel` | Chủ phòng gửi `{}` để hủy phòng đang chờ |
| `GET /api/games/{id}` | Khôi phục trạng thái ván. Sau lượt máy, `botEngine` là `katago` hoặc `fallback` |
| `POST /api/games/{id}/actions` | Gửi `{"type":"move","x":2,"y":3}`, `{"type":"pass"}` hoặc `{"type":"resign"}` |
| `GET /docs` | Dùng `Accept: application/json` để lấy nội dung cẩm nang. Điều hướng qua web để mở trang đọc |

## Kiểm tra

```sh
npm --prefix backend run typecheck
npm --prefix backend test
npm --prefix frontend run build
docker compose config --quiet
```

Bộ kiểm thử dùng SQLite tạm, khởi động lại backend để kiểm tra khôi phục ván và mô phỏng phản hồi KataGo. Để kiểm tra engine thật, chạy Compose rồi chơi một nước và xem tên máy trong bảng lượt đi.
