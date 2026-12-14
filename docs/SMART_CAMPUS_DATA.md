# Nguồn dữ liệu Smart Campus Đà Nẵng

## Bản đồ ba thành phố

Bản đồ mở tại Đà Nẵng. Chọn Hà Nội hoặc TP. Hồ Chí Minh để tải lớp dữ liệu của khu vực tương ứng. Lớp điểm gồm đại học và cao đẳng, công viên và vườn, tái chế, ga đường sắt và metro. Dữ liệu bao phủ các khung tọa độ đô thị ghi trong mã trích xuất. Mỗi điểm giữ liên kết đến đối tượng OpenStreetMap. Điểm đại diện của một vùng được tính từ khung bao hình học. [Bản trích xuất Việt Nam của Geofabrik](https://download.geofabrik.de/asia/vietnam.html) · [Bản quyền và giấy phép ODbL](https://www.openstreetmap.org/copyright)

| Thành phố | Đại học, cao đẳng | Công viên, vườn | Tái chế | Ga | Điểm nguy cơ ngập |
| --- | ---: | ---: | ---: | ---: | ---: |
| Đà Nẵng | 36 | 172 | 3 | 5 | 1 |
| Hà Nội | 177 | 645 | 12 | 118 | 0 |
| TP. Hồ Chí Minh | 190 | 921 | 7 | 18 | 0 |

Bản chụp cập nhật tới 04:20 ngày 23/11/2026 theo giờ Việt Nam. Số lượng đếm các đối tượng trong bản trích xuất, gồm các cơ sở khác nhau của cùng một trường. GeoJSON được cung cấp theo ODbL.

| Thành phố | Đại học, cao đẳng | Công viên, vườn | Tái chế | Ga | Điểm nguy cơ ngập |
| --- | ---: | ---: | ---: | ---: | ---: |
| Đà Nẵng | 36 | 172 | 3 | 5 | 1 |
| Hà Nội | 177 | 645 | 12 | 118 | 0 |
| TP. Hồ Chí Minh | 190 | 921 | 7 | 18 | 0 |

Bản chụp cập nhật tới 04:20 ngày 23/11/2026 theo giờ Việt Nam. Số lượng đếm các đối tượng trong bản trích xuất, gồm các cơ sở khác nhau của cùng một trường. GeoJSON được cung cấp theo ODbL.

Với các nút giao trong Phụ lục VIa có thể ghép chính xác qua nút chung của hai đường được đặt tên, bản đồ hiển thị điểm nguy cơ có liên kết tới quyết định và đối tượng OSM. Các đoạn đường còn lại tra được qua danh mục Thanh Khê.

Biểu đồ cập nhật theo ô lưới gần cơ sở đại học đã chọn hoặc điểm mô hình người dùng chọn. Dữ liệu trực tiếp từ API bao gồm AQI thang Mỹ, PM₂.₅, PM₁₀, nhiệt độ, lượng mưa, độ ẩm và gió. Tọa độ trên lớp môi trường là tọa độ ô lưới do nhà cung cấp trả về. Nhà cung cấp có thể trả cùng một ô cho nhiều điểm lấy mẫu. [Mô hình không khí Copernicus CAMS qua Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) · [Dự báo thời tiết Open-Meteo](https://open-meteo.com/en/docs)

Lớp mưa và nhiệt độ tô theo vùng đại diện quanh các ô mẫu trong khung đô thị. Chú giải mưa dùng mm trong 15 phút và để trong suốt ở mức 0. Biểu đồ mưa vẫn dùng lượng tích lũy theo giờ. Khi mở bản đồ, ứng dụng kiểm tra nguồn thời tiết khoảng 4 phút một lần và hiển thị cả giờ của giá trị mô hình và lần kiểm tra nguồn. Mô hình có lịch cập nhật riêng. Giá trị 15 phút tại Việt Nam có thể được nội suy theo thời gian từ mô hình. [Thông số thời tiết](https://open-meteo.com/en/docs) · [Lịch cập nhật mô hình](https://open-meteo.com/en/docs/model-updates)

Bản đồ nền vector dùng nhãn riêng **Quần đảo Hoàng Sa (Việt Nam)** và **Quần đảo Trường Sa (Việt Nam)**. Các nhãn nền có thể gây nhầm lẫn được lọc trong vùng quanh hai quần đảo. Nút **Xem Hoàng Sa và Trường Sa** đưa bản đồ tới góc nhìn có cả hai nhãn. [Bản đồ nền OpenFreeMap](https://openfreemap.org/quick_start/) · [Thông tin từ Bộ Ngoại giao Việt Nam](https://mofa.gov.vn/tin-chi-tiet/chi-tiet/viet-nam-khang-dinh-chu-quyen-khong-tranh-cai-doi-voi-hai-quan-dao-hoang-sa-va-truong-sa-10.html)

Để cập nhật tệp GeoJSON, tải PBF Việt Nam mới từ Geofabrik, cài gói Python `osmium`, rồi chạy:

```sh
python scripts/extract-city-map.py vietnam-latest.osm.pbf modules/web-app/public/data/cities
```

## Nguy cơ mưa ngập tại Thanh Khê

Mở bản đồ và chọn **Mưa và nguy cơ ngập · Thanh Khê**. API `GET /api/smart-campus` trả về dự báo mưa theo giờ, các cảnh báo đạt ngưỡng và danh mục nguy cơ có dẫn nguồn.

- **Nguy cơ ngập nền.** Bảy khu vực ở Thanh Khê được đối chiếu theo Phụ lục VIa, mục II, Quyết định 1657 của UBND TP Đà Nẵng. Dữ liệu lưu tên khu vực hoặc đoạn đường theo phụ lục. Tra cứu tình hình thực tế trên ứng dụng Danang Smart City. [Phụ lục VIa](https://pctt.danang.gov.vn/Portals/0/2025_%20UBND%20TP%20QD%201657%20phe%20duyet%20PHUONG%20AN%20UNG%20PHO%20THIEN%20TAI%20TREN%20DIA%20BAN%20THANH%20PHO.pdf) · [Hướng dẫn của thành phố](https://tralien.danang.gov.vn/chuyen-doi-so/cac-tinh-nang-ho-tro-ung-pho-thien-tai-tren-ung-dung-danang-smart-city-324820)
- **Mưa dự báo.** Open-Meteo cung cấp lượng mưa mô hình theo giờ tại tọa độ lấy mẫu đại diện cho khu vực Thanh Khê. Mốc thời gian của API là cuối khoảng tích lũy một giờ. Cảnh báo theo dõi của dự án dùng ngưỡng thử nghiệm 20 mm/giờ. Máy chủ tái sử dụng kết quả trong tối đa 5 phút, bỏ qua các khoảng giờ đã kết thúc và hiển thị trạng thái thiếu dữ liệu nếu nhà cung cấp không phản hồi. API miễn phí cho mục đích phi thương mại và không cần khóa. [Tài liệu API](https://open-meteo.com/en/docs) · [Điều kiện sử dụng](https://open-meteo.com/en/pricing)
- **Không khí quan trắc.** Đăng ký tài khoản OpenAQ để nhận API key miễn phí. Kiểm tra khoảng cách tới trạm, chất ô nhiễm, thời điểm đo và quyền sử dụng dữ liệu của nhà cung cấp trước khi đưa vào cảnh báo ở trường. Kết nối OpenAQ v3 cần triển khai thêm. [Đăng ký và xác thực](https://docs.openaq.org/using-the-api/quick-start) · [Hạn mức](https://docs.openaq.org/using-the-api/rate-limits)
- **OpenWeather.** Tạo khóa cho bộ thu thập hiện có rồi đặt `OPENWEATHER_API_KEY` trong `infrastructure/docker/.env`. Xoay vòng khóa cũ nếu từng dùng giá trị có trong lịch sử Git. [OpenWeather API keys](https://home.openweathermap.org/api_keys)
- **Giao thông.** TomTom có thể cấp khóa để thử nghiệm API tốc độ và sự cố giao thông. Cần xác nhận độ phủ tại Thanh Khê và điều kiện lưu hoặc phân phối lại dữ liệu trước khi triển khai. [Gói API TomTom](https://docs.tomtom.com/pricing)

Bài Nhân Dân được trích trong bản thuyết minh nói 30–40% cửa thu nước bị che, nên chưa đủ căn cứ để trích làm số lượng điểm ngập. Con số thí điểm, tỷ lệ xác minh và p95 trong bản thuyết minh cần dữ liệu khảo sát hoặc kết quả đo tương ứng. [Bài Nhân Dân](https://nhandan.vn/da-nang-chu-dong-khoi-thong-cong-ranh-de-ung-pho-ngap-ung-do-mua-lon-post916879.html)

Các bản ghi từ SQL seed là dữ liệu minh họa, kể cả khi cột nguồn chứa tên nhà cung cấp. Khi kiểm chứng thông tin để đưa vào thuyết minh, đối chiếu bản ghi với API hoặc tài liệu gốc và thời điểm đo thực tế.
