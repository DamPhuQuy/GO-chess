# Cờ Vây

Chơi trên bàn 9×9 hoặc 19×19 với máy hoặc một người bạn. Trang web mặc định dùng tiếng Anh. Chọn **EN** hoặc **VI** ở đầu trang để đổi ngôn ngữ ngay trong ván hoặc bài học. Trình duyệt ghi nhớ lựa chọn này trong `localStorage` với khóa `go-language`. Mục **Rules** (Luật chơi) tại `/docs` hướng dẫn luật chơi. NestJS kiểm tra nước đi, quản lý phiên đăng nhập và lưu ván vào SQLite.

Trong **Rules**, thử ba nước đầu ở `/docs#muc-tieu-va-ban-co`, học cách đếm diện tích tại `/docs#ket-thuc-va-tinh-diem` và xem cách mời bạn tại `/docs#choi-trong-ung-dung`. Cẩm nang có 21 mục, 32 hình minh họa và liên kết trực tiếp tới từng bài trong giáo trình.

- **Beginner · 9×9** ở `/docs#cuu-quan-9x9` gồm bốn bài tập cứu quân, nhận biết hình sống chết, thí quân và giành điểm cuối.
- **Intermediate · 19×19** ở `/docs#huong-choi-19x19` gồm bốn bài về hướng chơi, chọn định thức, xâm nhập hay giảm đất và quyết định khi tranh ko.

Bạn có thể tự đi cả hai màu, xem từng nước mẫu và lùi lại để thử cách khác. Bàn tập giải thích một số phương án thường gặp. Mỗi hình ghi nhớ bước đang xem trong thẻ trình duyệt hiện tại, kể cả khi bạn đổi ngôn ngữ.

Mở **Textbook** (Giáo trình) tại `/learn` để học 17 chương của *An Introduction to Go*. Chương 9 cho đi từng nước đua khí và bắt trả. Chương 10 cho thử bắt lại ko ngay và sau khi trao đổi ở nơi khác. Bàn tập tách biệt với ván thật. Trình duyệt lưu bước đang học trong `sessionStorage` của thẻ hiện tại. Các liên kết đến chương, hình cờ và sáu bộ ôn tập mở bản tiếng Anh tại `frontend/public/books/An_Introduction_to_Go.pdf`. Trình duyệt chỉ tải PDF khi bạn mở sách.

## Chạy bằng Docker Compose

Từ thư mục gốc, chạy Docker Compose để khởi động Nginx, backend và KataGo bản CPU.

```sh
docker compose up --build -d
docker compose ps
```

Mở <http://localhost:8088>. Có thể đổi cổng web bằng `FRONTEND_PORT`. Giữ cổng backend 8080 khi dùng cấu hình Nginx đi kèm. Lần dựng đầu cần tải image và thêm khoảng 99 MB cho [mạng Human SL của KataGo](https://katagotraining.org/extra_networks/). Docker kiểm tra SHA-256 trước khi đưa mạng vào image.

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

Để dùng KataGo khi phát triển, chạy `docker compose up --build -d katago` ở thư mục gốc. Backend gọi `KATAGO_API_URL` (mặc định `http://127.0.0.1:2718`). Khi chạy cả bộ bằng Compose, backend dùng `http://katago:2718`, có thể đổi bằng `DOCKER_KATAGO_URL`.

## Chơi và tiếp tục ván

- **Đấu với máy** có thể chơi ngay dưới dạng khách. Người chơi cầm Đen, máy cầm Trắng. Nếu quá hạn HTTP 12 giây, dịch vụ lỗi hoặc không có nước hợp lệ, giao diện báo máy dự phòng đã đi thay.
- **Đấu hai người** cần hai tài khoản riêng. Chọn *Player*, đăng ký hoặc đăng nhập, tạo phòng rồi gửi mã mời 6 chữ số cho đối thủ. Với phòng riêng, gửi thêm mật khẩu. Đối thủ đăng nhập trên thiết bị hoặc hồ sơ trình duyệt khác và nhập mã vào *Join with an invite code*. Chủ phòng cầm Đen và có thể hủy trước khi Trắng vào. Bàn cờ cập nhật mỗi 2 giây.
- **Đặt quân** bằng chuột, chạm hoặc dùng phím mũi tên rồi nhấn Enter hoặc phím cách. Chế độ *Confirm taps* cho chọn lại trước khi đặt quân bằng chuột hoặc chạm, mặc định bật trên bàn 19×19 ở màn hình nhỏ hoặc cảm ứng. Quân mờ là nước đang gửi. Chấm đỏ đánh dấu nước đã được xác nhận.
- **Rời bàn** bằng *Back to setup* để giữ ván. Người đã đăng nhập có thể mở *Game history* để tiếp tục ván hoặc xem kết quả. Khi đủ hai người, mỗi bên có thể xác nhận đầu hàng ngay cả lúc đang chờ. Rời thẻ không tính là đầu hàng.
- **Ván khách** lưu mã trong thẻ hiện tại. Chọn *Resume guest game* để tiếp tục. Đóng thẻ hoặc thay ván có thể làm mất đường vào ván. Chỉ chia sẻ mã mời của phòng hai người, vì ai có ID đầy đủ của ván khách đều có thể tiếp tục ván đó.
- **Luật chơi** gồm bắt quân, cấm tự sát và ko đơn giản. Hãy bắt hết nhóm chết trước khi hai bên bỏ lượt liên tiếp. Ứng dụng tính ngay diện tích gồm quân trên bàn và các vùng trống chỉ giáp một màu. Trắng được cộng 7,5 điểm komi. Bật *Show territory* để xem các điểm đất và điểm trung lập. Quân bắt được không cộng thêm điểm.

Khi nâng cấp, SQLite tự thêm bảng phiên và các cột cấu hình máy. Hãy đăng nhập lại bằng tài khoản cũ. Ván tùy chỉnh tạo trước bản cập nhật dùng 100 lượt nếu cơ sở dữ liệu cũ chưa lưu mức đã chọn.

## Độ khó KataGo

| Mức | Mục tiêu lượt tìm kiếm mỗi nước | Thời gian tìm kiếm yêu cầu |
|---|---:|---:|
| Tập sự | 2 | 2 giây |
| Dễ | 4 | 2 giây |
| Trung bình | 8 | 3 giây |
| Khó | 16 | 5 giây |
| Cao thủ | 32 | 9 giây |
| Tùy chỉnh | 1–2.000 | 10 giây |

Ván đã lưu theo tên mức dùng ngân sách mới khi mở lại. Ván tùy chỉnh giữ số lượt đã chọn. Trường `visits` của ván là mục tiêu. Số lượt thực tế trong `rootInfo.visits` có thể thấp hơn khi hết giờ hoặc cao hơn một chút khi nhiều luồng kết thúc cùng lúc. [Cấu hình CPU](katago/analysis.cfg) cho phép phân tích bốn thế cờ song song. Khi quá tải, yêu cầu vẫn có thể phải đợi.

Tập sự lấy mẫu các nước hợp lệ theo [Human SL](https://github.com/lightvector/KataGo/blob/v1.18.2/docs/Analysis_Engine.md#L459-L474) với hồ sơ `rank_20k`. Hồ sơ này mô phỏng lối chơi, chưa chứng nhận hạng 20 kyu. Máy chỉ bỏ lượt hoặc đầu hàng khi tìm kiếm chính xếp hành động đó đầu tiên. Nếu máy chủ ngoài từ chối hồ sơ với HTTP 400, backend thử lại một lần trong cùng hạn chờ và dùng phân bố nước đi của mạng chính.

## API chính

Các yêu cầu POST dùng `Content-Type: application/json`. Trình duyệt gửi cookie phiên cùng nguồn. Server xác định người chơi qua cookie, vì vậy không gửi `creatorId`, `playerId` hay `role` từ client.

Khi tạo ván, vào phòng, lấy ván theo ID, gửi nước đi hoặc hủy phòng, giao diện gửi `X-Expected-User` với ID tài khoản đang hiển thị hoặc `guest` nếu chưa đăng nhập. Nếu giá trị này khác với phiên hiện tại, máy chủ từ chối yêu cầu với HTTP 409. Giao diện cập nhật tài khoản và không tự gửi lại nước đi.

| Đường dẫn | Chức năng |
|---|---|
| `GET /api/health` | Kiểm tra backend |
| `POST /api/users/register`, `POST /api/users/login` | Gửi `username` và `password` để nhận cookie HttpOnly có thời hạn 7 ngày. Mật khẩu tài khoản mới cần ít nhất 6 ký tự. Mật khẩu mới của tài khoản và phòng tối đa 72 byte UTF-8 |
| `GET /api/users/me`, `POST /api/users/logout` | Lấy hồ sơ hiện tại hoặc gửi `{}` để thu hồi phiên |
| `GET /api/users/{id}/games` | Xem ván của mình, tên đối thủ `opponent_name` và màu đến lượt `to_move` khi ván hai người đang diễn ra |
| `POST /api/games` | Gửi `{"boardSize":9}` để đấu máy hoặc `{"boardSize":19,"opponentType":"HUMAN","gameMode":"PUBLIC"}` để tạo phòng. Phòng `PRIVATE` cần thêm `password` |
| `POST /api/games/join` | Gửi `inviteCode` dạng chuỗi và `password` nếu là phòng riêng |
| `POST /api/games/{id}/cancel` | Chủ phòng gửi `{}` để hủy phòng đang chờ |
| `GET /api/games/{id}` | Khôi phục ván. Khi có `lastMove`, `lastMoveCaptures` cho biết số quân bị bắt ở nước ấy. Khi tính diện tích, `result.score.territory` ánh xạ tọa độ trống tới `black`, `white` hoặc `neutral`. Sau lượt máy, `botEngine` là `katago` hoặc `fallback` |
| `GET /api/games/code/{inviteCode}` | Người đã tham gia có thể lấy ván hai người theo mã mời. Áp dụng cùng kiểm tra tài khoản và `X-Expected-User` như khi lấy theo ID |
| `POST /api/games/{id}/actions` | Gửi `{"type":"move","x":2,"y":3,"expectedMoveNumber":0}`, `{"type":"pass","expectedMoveNumber":2}` hoặc `{"type":"resign","expectedMoveNumber":4}` |
| `GET /docs` | Dùng `Accept: application/json` để lấy nội dung cẩm nang bằng tiếng Anh. Gọi `GET /docs?lang=vi` với cùng header để lấy bản tiếng Việt |

Mọi nước đi, kể cả bỏ lượt và đầu hàng, đều cần `expectedMoveNumber` bằng `moveNumber` của bàn đang hiển thị. Server trả HTTP 400 nếu thiếu trường này hoặc giá trị không phải số nguyên không âm. Nếu số nước đã thay đổi, server trả HTTP 409 và giữ nguyên ván. Hãy tải lại trạng thái để người chơi quyết định lại.

## Kiểm tra

```sh
npm --prefix backend run typecheck
npm --prefix backend test
node --test frontend/test/*.test.mjs
npm --prefix frontend run build
docker compose config --quiet
```

Bộ kiểm thử dùng SQLite tạm, khởi động lại backend để kiểm tra khôi phục ván và mô phỏng phản hồi KataGo. Để kiểm tra engine thật, chạy thêm các lệnh sau từ thư mục gốc. Phép đo so sánh trung vị lượt tìm kiếm trên từng cỡ bàn, kiểm tra Human SL, bỏ lượt và hai ván Cao thủ đồng thời. Hiệu năng phụ thuộc CPU, tải và bộ nhớ đệm.

```sh
docker compose up --build --wait katago
npm --prefix backend run build
KATAGO_API_URL=http://127.0.0.1:2718 node backend/test/katago-live.mjs
```
