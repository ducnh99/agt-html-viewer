# HTML Viewer - Powered by Agentic

Ứng dụng thử HTML và chia sẻ link tạm thời trong 24 giờ, nằm tại `D:\CODE\2027\html-preview`, ngang cấp và chạy độc lập với dự án `webagent-client`.

## Chạy local

Yêu cầu Node.js **22.15+** và npm. Chưa cần cài MongoDB riêng, Docker hay kết nối database trên server.

```powershell
cd D:\CODE\2027\html-preview
npm install
npm run dev
```

- Giao diện: http://localhost:5173
- Backend: http://127.0.0.1:3001/api/health
- MongoDB local: `mongodb://127.0.0.1:27018`, database `html_drop`.
- Nhấn **Ctrl+C** để dừng toàn bộ.

Lần cài/chạy đầu cần mạng để tải MongoDB từ nguồn phân phối chính thức. `mongodb-memory-server` dùng làm trình quản lý tiến trình phát triển: thực tế chạy `mongod` với **WiredTiger và dbPath cố định**, không phải mock database hay chỉ lưu trong RAM. Dữ liệu nằm tại `.local/mongodb`, binary được cache trong `node_modules/.cache/mongodb-memory-server`. Chỉ chạy một tiến trình `npm run dev` tại một thời điểm.

Database local và API chỉ bind loopback. Vite mở cổng 5173 trên các interface để điện thoại cùng mạng có thể truy cập qua proxy `/api`.

## Cách thử

1. Dán HTML, dùng mẫu có sẵn hoặc mở file `.html` từ máy.
2. Xem preview trực tiếp, đổi desktop/tablet/điện thoại. Có thể tắt tự cập nhật hoặc mở preview lớn.
3. Bấm **Tạo link** trên header, nhập mật khẩu bắt buộc (6–128 ký tự) trong modal.
4. Xác nhận tạo link, sau đó bấm Copy để sao chép link.
5. Link sử dụng cùng địa chỉ đang mở giao diện. Với điện thoại, mở giao diện bằng IP Wi-Fi của máy tính thay cho localhost trước khi tạo link. Máy tính và điện thoại phải cùng mạng, máy tính cần giữ ứng dụng đang chạy. Nếu không truy cập được, kiểm tra IP/mạng VPN và quyền truy cập cổng 5173 trong firewall.
6. Mọi link mới đều yêu cầu nhập đúng mật khẩu trước khi API trả HTML. Các link công khai đã tạo trước thay đổi này tiếp tục hoạt động đến thời điểm hết hạn cũ.

Mỗi link là một snapshot độc lập; sửa bản nháp không thay nội dung link cũ. Bản nháp được ghi nhớ trên trình duyệt hiện tại. Giao diện chỉ gồm editor theo phong cách VS Code và preview chiếm trọn màn hình; trên điện thoại chuyển qua lại bằng tab HTML/Preview trên header. Mật khẩu chia sẻ không lưu trong localStorage.

## Nhận diện

Tên hiển thị: **HTML Viewer - Powered by Agentic**. Logo Agentic được copy từ `webagent-client/public/brand/agentic-symbol.png`, hiển thị nhỏ ngang hàng với chữ Agentic ở thanh trạng thái preview và dẫn tới https://agentic.vn. Header chỉ hiển thị HTML Viewer. HTML mẫu nhúng logo bằng data URI để mở độc lập khi tải xuống hoặc chia sẻ. Bản nháp đang có chỉ tự đổi sang mẫu mới nếu trùng chính xác mẫu cũ, chưa sửa nội dung.

Ô mật khẩu khi tạo link là input text, hiển thị trực tiếp nội dung và không có nút mắt. Ô mật khẩu mở file mặc định ẩn, có nút mắt để hiện/ẩn; nút mắt không gửi form.

## Split layout

Kéo vạch giữa code/preview để đổi chiều rộng, mỗi pane tối thiểu 320px. Nhấp đúp/Enter về 50/50; phím mũi tên, Home, End hỗ trợ bàn phím. Tỉ lệ lưu trên trình duyệt và tự kẹp theo kích thước cửa sổ. Màn hình <=700px tiếp tục dùng tab HTML/Preview.

## Bảo mật của bản local

HTML lưu trong MongoDB như văn bản, không được thực thi hoặc dùng làm đường dẫn file trên server. API trả JSON, metadata chưa xác thực che tên file được bảo vệ. Mật khẩu mới tối thiểu 6 ký tự, lưu bằng scrypt; link cũ giữ mật khẩu cũ. Giới hạn 5 lượt mở/IP/phút, tối đa 16 tác vụ băm đang chờ, body request có trần và timeout. Request từ Origin ngoài FRONTEND_ORIGINS hoặc Origin null bị chặn (local chưa cấu hình dùng same-origin), và có các header chống MIME sniffing/nhúng trang. Không có health polling.

Đây là các lớp giảm rủi ro, không phải chứng nhận chống mọi tấn công. Trước khi public: HTTPS, giới hạn tạo link cho chủ sở hữu hoặc tài khoản, quota toàn hệ thống và giới hạn ở reverse proxy; MongoDB dùng tài khoản ít quyền, không mở cổng công khai. Preview nên tách origin riêng. HTML hiện không mã hoá trong database; ai có quyền đọc database/backup vẫn có thể đọc nội dung. JavaScript do người xem chủ động bật vẫn có thể gây treo tab hoặc lợi dụng tài nguyên hiển thị ngoài để gửi dữ liệu. TTL không xoá backup hoặc file người xem đã tải.

## Link editor

Link chia sẻ mới dùng `/e/:slug`. Nhập đúng mật khẩu sẽ nạp HTML vào editor đầy đủ (code + preview), không có trang preview riêng. Link cũ `/p/:slug` tự đổi sang `/e/:slug` và cũng mở editor. Bản nháp của mỗi link lưu riêng theo slug và thời điểm tạo, không ghi đè bản nháp trang chủ. Tải lại link cần xác thực lại; sửa HTML rồi tạo link sẽ tạo snapshot mới. Editor đang mở đóng khi link hết hạn.

## Ngôn ngữ giao diện

Giao diện mặc định là English, có thêm Tiếng Việt. Bộ chọn có cờ SVG nằm ngay bên trái nút tạo link trên header; trang xem link và trang nhập mật khẩu cũng có bộ chọn. Lựa chọn lưu trên trình duyệt và đồng bộ giữa các tab. Nhãn, tooltip, modal, thông báo lỗi, thời gian và tìm kiếm trong editor được dịch; nội dung HTML và tên trang người dùng nhập được giữ nguyên. Bản dịch tập trung tại `client/src/i18n.js`.

## Phạm vi bản 0.1

- Frontend: React, Vite, **JavaScript/JSX**, CSS, CodeMirror và Lucide.
- Backend: Node.js, Fastify, TypeScript, MongoDB driver chính thức; không Mongoose.
- Một HTML tối đa **500.000 ký tự Unicode và 1 MiB (1.048.576 byte) UTF-8**, áp dụng đồng thời ở editor, import file và backend. Không cắt nội dung âm thầm; paste vượt giới hạn bị từ chối. Không có giới hạn riêng số dòng/độ dài mỗi dòng. CSS/JS nhúng được hỗ trợ; ảnh, font và thư viện ngoài phải có URL mà thiết bị xem truy cập được.
- Chưa hỗ trợ upload cả thư mục, ZIP hoặc các file tương đối như `./style.css` và `./image.png`.
- Chưa có tài khoản, chỉnh sửa link đã phát hành, khôi phục mật khẩu hay quyền tạo link dành riêng cho chủ sở hữu. Bản này dành cho thử local trong mạng tin cậy.
- Preview mặc định không chạy JavaScript. Nút JS bật thực thi khi người dùng chủ động chọn; iframe khi đó chỉ có `allow-scripts`, không có `allow-same-origin`, popup, top-navigation hoặc form. CSP chặn fetch/XHR, eval, iframe lồng và worker. Tài nguyên ảnh/CSS/font/media ngoài vẫn có thể tải qua HTTP(S), nên có thể tiết lộ IP cho chủ tài nguyên. HTML không được render trực tiếp vào DOM của ứng dụng. Form, iframe lồng và truy cập storage theo origin bị giới hạn; một số ứng dụng web phức tạp có thể không chạy như khi host thông thường. Script ngoài chỉ chạy khi bật JS; CSS và tài nguyên hiển thị ngoài vẫn có thể tải.
- Mật khẩu được băm với `scrypt` và salt ngẫu nhiên; có giới hạn số lần tạo link/mở nội dung theo IP. Slug mới ngẫu nhiên **5 ký tự** (30 bit), có unique index và tự thử lại khi trùng; link cũ 10 và 16 ký tự vẫn mở được. Tên trang tự lấy từ thẻ `<title>` trong HTML (hoặc `HTML Viewer` nếu không có); modal không có ô nhập tên. Metadata công khai chỉ có slug, trạng thái bảo vệ và thời hạn; tên trang được bảo vệ chỉ trả sau khi mở đúng mật khẩu. HTML được kiểm tra mật khẩu ở server.
- Nội dung trả về có `Cache-Control: no-store`. Người xem đã nhận HTML vẫn có thể lưu hoặc chụp lại; mật khẩu và hết hạn không thu hồi được các bản sao đó.

Giao diện không gọi `/api/health` khi mở trang hoặc theo chu kỳ. API này chỉ giữ để kiểm tra thủ công. Modal chia sẻ chỉ có link và nút Copy; không có bộ chọn địa chỉ, QR hoặc nút mở trang. Lỗi kết nối được hiển thị khi người dùng tạo hoặc mở link. Màn nhập mật khẩu chỉ có biểu tượng code của HTML Viewer, ô mật khẩu, nút mở editor và dòng Powered by Agentic; không có nút quay lại.

## Giới hạn tạo link theo IP

Mỗi IP tối đa **3 link còn hạn** cùng lúc. Backend lưu IP và vị trí 0–2 trong document, với unique index trên cặp IP/vị trí. Việc giữ vị trí hoặc thay link hết hạn là thao tác MongoDB nguyên tử, nên nhiều yêu cầu đồng thời hoặc nhiều API instance vẫn không vượt quá giới hạn. Quota được lưu trên đĩa, không mất khi khởi động lại. Khi đầy trả HTTP 429, mã ACTIVE_LINK_LIMIT và Retry-After. Link hết hạn giải phóng vị trí ngay, không phải chờ TTL dọn.

Vite ghi đè X-Forwarded-For bằng IP kết nối thật; API local chỉ tin proxy loopback. Chạy production qua reverse proxy trên cùng máy cần NODE_ENV=production và TRUST_PROXY=loopback, đồng thời proxy phải ghi đè header chuyển tiếp. Không tin các header IP tuỳ ý từ client. Các thiết bị dùng chung IP được tính chung quota. Link đã tạo trước tính năng này không có IP gốc nên không thể quy ngược vào quota; chúng tiếp tục hết hạn theo lịch cũ.

## Hết hạn và xoá dữ liệu

Mỗi document có `createdAt`, `expiresAt` kiểu BSON Date. Server tạo TTL index:

```js
{ key: { expiresAt: 1 }, expireAfterSeconds: 0 }
```

API luôn truy vấn `expiresAt > hiện tại`, nên link ngừng truy cập đúng lúc hết 24 giờ, không phải đợi TTL xoá. Viewer đang mở cũng gỡ iframe khi đến hạn và kiểm tra lại khi quay về tab. MongoDB xoá document bằng tác vụ nền khi database chạy, có thể trễ hơn thời điểm hết hạn. Khi ứng dụng tắt, TTL tiếp tục xử lý ở lần khởi động sau.

Hết hạn áp dụng cho bản lưu phía server. Bản nháp trong trình duyệt, file tải xuống, bản sao của người xem và backup của database không tự bị xoá theo TTL.

## Dùng một MongoDB khác sau này

Copy `.env.example` thành `.env` tại thư mục gốc ứng dụng, cập nhật `MONGODB_URI` và `MONGODB_DB`, rồi chạy:

```powershell
npm run dev:external-db
```

Lệnh này chạy frontend/backend và không khởi động MongoDB local tự quản lý. Không đưa URI chứa mật khẩu vào source code hay biến môi trường frontend.

## Cấu trúc

```text
client/                  React + Vite, hoàn toàn JavaScript
  src/App.jsx            Editor, chia sẻ, trang xem và mật khẩu
  src/CodeEditor.jsx     CodeMirror tải khi cần
  src/api.js             API, local storage, dựng tài liệu iframe
server/
  src/app.ts             Routes, validation, index, rate limit
  src/security.ts        Băm và kiểm tra mật khẩu
  src/index.ts           MongoDB connection và vòng đời API
  test/api.test.ts       Kiểm thử tích hợp bằng MongoDB thật riêng biệt
scripts/
  dev.mjs                Chạy và dừng ba tiến trình local
  mongo.mjs              MongoDB local lưu bền trên đĩa
```

## API

| Method | Endpoint | Nội dung |
| --- | --- | --- |
| GET | `/api/health` | Kiểm tra database và địa chỉ local |
| POST | `/api/previews` | `{html, password, title?}` → metadata và slug |
| GET | `/api/previews/:slug` | Metadata; không trả HTML hoặc password hash |
| POST | `/api/previews/:slug/open` | `{password?}` → HTML nếu đúng mật khẩu và còn hạn |

## Kiểm tra và build

```powershell
npm run check
npm test
npm run build
```

Test chạy MongoDB riêng trên cổng ngẫu nhiên, không dùng dữ liệu ở `.local/mongodb`. Kiểm tra public/private link, password hash, hết hạn dù document vẫn tồn tại, validation, kích thước UTF-8, index và rate limit.

Sau build, `npm start` chạy backend API đã biên dịch ở cổng 3001. Muốn dùng cách phục vụ frontend cùng backend cũ phải đặt `SERVE_CLIENT=true`. Lệnh này yêu cầu MongoDB đã chạy (`npm run db` trong terminal riêng hoặc cấu hình database ngoài). Bản thử hiện tại chưa triển khai lên server.

## Cấu hình deploy tách FE/BE

Giữ monorepo, FE lên Vercel và BE/MongoDB ở server tự host. Đã có vercel.json tại gốc, biến VITE_API_BASE_URL phía FE, FRONTEND_ORIGINS phía BE và mẫu Nginx. Xem [hướng dẫn deploy](deploy/README.md). Chỉ chuẩn bị cấu hình, chưa deploy.
