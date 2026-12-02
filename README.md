# Liên Minh Counter

Chạy `npm install` và `npm run dev`. Trang tải danh sách và ảnh tướng từ Riot Data Dragon khi mở. Mỗi ô đội hình chấp nhận toàn bộ tướng để xử lý flex pick.

## Tạo thống kê Ranked Solo/Duo

Cần Node.js 20+, kết nối Internet, Riot API key trong biến môi trường `RIOT_API_KEY` và tệp `puuids.json` chứa mảng PUUID của các tài khoản dùng để lấy mẫu. Chọn cụm định tuyến Match-V5 tương ứng. `sea` dùng cho Việt Nam. Patch là hai phần đầu của `info.gameVersion` trong dữ liệu Match-V5.

```sh
node scripts/riot-stats.mjs sea 16.23 puuids.json public/riot-stats.json
```

Mỗi tài khoản cung cấp tối đa 100 ID Ranked Solo/Duo gần nhất. Công cụ loại ID trùng, lọc patch và bỏ trận dưới 15 phút hoặc thiếu vị trí hợp lệ. Thống kê phản ánh các tài khoản đã lấy mẫu. Để phân tích theo rank cần tập mẫu có thông tin rank và cách phân nhóm riêng.

Win Lane là tỷ lệ dẫn vàng ở phút 15 khi đối đầu tướng cùng vị trí, trừ Jungle. Mẫu không có timeline phút 15 chỉ đóng góp vào Win Game. API key chỉ dùng trong tiến trình Node, không đặt trong mã React hay biến `VITE_*`.

Trang tự tải `public/riot-stats.json`. Dùng `VITE_STATS_URL` trong `.env.local` nếu lưu bộ dữ liệu ở URL khác. Chạy lại công cụ để cập nhật bộ số liệu theo patch mong muốn.

Khi đội hình trống, trang gợi ý theo vị trí và ưu tiên Win Game chung nếu JSON có thống kê trong `picks`. Sau khi đổi vị trí hoặc đội hình, bấm **Gợi ý tướng** để xem kết quả mới.




## Lấy mẫu cộng đồng Việt Nam

Chế độ này tự lấy mẫu tài khoản từ bảng xếp hạng Ranked Solo/Duo trên VN2, từ Iron đến Challenger. Công cụ lấy mẫu ở nhiều trang bảng xếp hạng, kiểm tra các trận gần nhất của từng tài khoản, loại trận trùng và lọc theo patch. Đây là số liệu của mẫu cộng đồng trong lần chạy, không phải toàn bộ máy chủ. Bậc xếp hạng dùng để lấy mẫu tài khoản, không dùng để phân loại từng trận.

```powershell
$env:RIOT_API_KEY = Read-Host -MaskInput "Nhap Riot API key"
node scripts/riot-stats.mjs sea 16.23 --community public/riot-stats.json
Remove-Item Env:RIOT_API_KEY
```

Thay `16.23` bằng patch cần phân tích. Khi script ghi xong, tải lại trang để dùng dữ liệu mới.

Late game là tỷ lệ thắng trong các trận kéo dài từ 30 phút. Tạo lại bộ thống kê Riot để bổ sung trường này. Các tệp đã xuất trước đó vẫn dùng được và hiển thị dấu — ở cột Late game.

### Mở rộng bộ mẫu qua nhiều lần chạy

Mặc định chế độ cộng đồng lấy mẫu từ hai trang mỗi nhóm rank, hai tài khoản mỗi trang và kiểm tra tối đa 12 trận gần nhất mỗi tài khoản. Có thể chỉnh ba tham số cuối theo thứ tự số trang, số tài khoản mỗi trang, số trận mỗi tài khoản.

```powershell
node scripts/riot-stats.mjs sea 16.23 --community public/riot-stats.json 3 3 20
```

Script giữ kết quả theo ID trận trong `.riot-cache.local` để lần sau cộng dồn các trận cùng patch và tránh tải lại trận đã kiểm tra. Dữ liệu cũ xuất trước khi có cache không chứa ID trận nên không thể gộp trực tiếp. Lần chạy đầu tạo cache mới.


Có thể thêm mục tiêu ở cuối lệnh. Ví dụ đặt mục tiêu 20.000 trận hợp lệ, lấy mẫu 5 trang mỗi nhóm rank, 10 tài khoản mỗi trang, 30 trận gần nhất mỗi tài khoản:

```powershell
node scripts/riot-stats.mjs sea 16.23 --community public/riot-stats.json 5 10 30 20000
```

Nếu đợt lấy mẫu hết trận trước khi đạt mục tiêu, script vẫn cập nhật thống kê từ các trận hợp lệ đã lưu. Chạy lại với cache hiện tại để tiếp tục.

