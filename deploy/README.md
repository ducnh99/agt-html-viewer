# FE Vercel + backend tự host (chưa deploy)

Giữ nguyên một repository gồm client/, server/, shared/. FE gọi trực tiếp API qua HTTPS; MongoDB chỉ kết nối từ BE. Các domain dưới đây là ví dụ, cần thay bằng domain thực tế.

## Frontend trên Vercel

- Import repository, Root Directory: gốc repository (để mặc định), không chọn client/ vì build cần shared/ và package-lock.json gốc.
- vercel.json tại gốc đã đặt Framework Vite, install chỉ workspace client, build npm run build:client, output client/dist. Không chạy MongoDB hay build backend trên Vercel.
- Trong Environment Variables đặt VITE_API_BASE_URL=https://api.example.com (không có /api cuối URL), cho từng môi trường Production/Preview cần dùng.
- Rebuild khi đổi VITE_API_BASE_URL: Vite nhúng giá trị tại thời điểm build. Biến VITE_* là công khai, không đặt mật khẩu hay MongoDB URI vào đó.
- Thiếu API origin hoặc dùng HTTP khi build trên Vercel sẽ báo lỗi. Local để trống dùng proxy /api cũ.
- SPA rewrite trả index.html cho đường dẫn editor /e/:slug và link cũ /p/:slug. Security headers được khai báo riêng vì header của Vite dev không áp dụng lên Vercel.
- Link chia sẻ luôn lấy window.location.origin của FE, không dùng domain API.

## Backend tự host

Yêu cầu Node.js 22.15+, npm; MongoDB của bạn phải đang chạy. Lưu đủ server/, shared/, package.json và package-lock.json, hoặc clone cả repo. Các lệnh sau thực hiện tại gốc repo trên server khi sẵn sàng:

~~~sh
cp deploy/backend.env.example .env
# Chỉnh .env trước khi chạy, không commit file này.
npm ci --workspace server --include-workspace-root=false
npm run build:server
NODE_ENV=production npm run start:server
~~~

- MONGODB_URI: URI thật, user ít quyền cho đúng database; URL-encode ký tự đặc biệt trong user/password.
- FRONTEND_ORIGINS=https://viewer.example.com: danh sách origin FE chính xác, phân cách bằng dấu phẩy. Không dùng wildcard *.vercel.app. Muốn dùng preview deployment phải thêm đúng origin của preview đó rồi khởi động lại BE.
- Production từ chối khởi động nếu thiếu FRONTEND_ORIGINS hoặc MONGODB_URI. Origin production phải dùng HTTPS.
- HOST=127.0.0.1, PORT=3001: chỉ bind nội bộ, Nginx trên cùng host public HTTPS ở api.example.com. Không mở cổng Node/MongoDB ra Internet.
- TRUST_PROXY=loopback chỉ khi Nginx cùng host và ghi đè X-Forwarded-For. File nginx.conf.example dùng $remote_addr thay vì nối header client, giữ quota 3 link/IP chính xác. Nếu proxy ở máy/container khác, cần cấu hình trust chính xác cho topology đó trước khi dùng; không bật trust toàn bộ.
- SERVE_CLIENT=false: BE chỉ phục vụ API, không cần client/dist. Tuỳ chọn true dành cho cách host chung cũ.
- Có thể dùng process manager hoặc systemd để giữ tiến trình; cấu hình service, TLS, DNS và firewall chưa được áp dụng bởi thay đổi này.
- CORS cho GET/POST/OPTIONS và Content-Type, không dùng cookie cross-origin. Origin null và domain ngoài danh sách bị chặn. CORS không thay thế xác thực: CLI có thể gửi request không Origin, nên mật khẩu, quota và rate limit vẫn kiểm tra ở BE.

nginx.conf.example là file mẫu, chưa cài vào Nginx. Thay domain/certificate path, xác minh bằng nginx -t trước khi reload lúc triển khai. Không khai báo CORS thêm ở Nginx vì Fastify quản lý để tránh header trùng.

## Local và kiểm tra

npm run dev vẫn chạy Vite, API và MongoDB local như trước, không cần thêm env. Nếu muốn thử FE gọi BE khác origin, đặt VITE_API_BASE_URL=http://127.0.0.1:3001 trong client/.env.local và FRONTEND_ORIGINS=http://localhost:5173 trong .env gốc, rồi restart dev. Xoá giá trị thử để quay về proxy local. client/.env.local được gitignore.

~~~sh
npm run check
npm test
npm run build:server
npm run build:client
~~~

Sau khi deploy thật cần kiểm tra: mở trực tiếp /e/:slug và refresh, tạo/mở link từ domain FE đúng, origin lạ bị chặn, và IP khác nhau có quota riêng sau Nginx. Chưa thể xác minh DNS/TLS/reverse proxy thực tế khi chưa deploy.

Tài liệu: [Vercel build settings](https://vercel.com/docs/builds/configure-a-build), [Vite trên Vercel](https://vercel.com/docs/frameworks/frontend/vite), [Fastify CORS](https://github.com/fastify/fastify-cors).
