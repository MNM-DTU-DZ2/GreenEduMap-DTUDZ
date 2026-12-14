export const floodSource = {
  name: "UBND TP Đà Nẵng · Quyết định 1657 · Phụ lục VIa",
  url: "https://pctt.danang.gov.vn/Portals/0/2025_%20UBND%20TP%20QD%201657%20phe%20duyet%20PHUONG%20AN%20UNG%20PHO%20THIEN%20TAI%20TREN%20DIA%20BAN%20THANH%20PHO.pdf",
  year: 2025,
};

// Selected entries in section II (Thanh Khê). The appendix lists street
// segments and areas by name, so retain that precision.
export const floodAreas = [
  { entry: 1, name: "Nguyễn Văn Linh – Hàm Nghi" },
  { entry: 2, name: "Lê Duẩn, từ Ống Ích Khiêm đến Hoàng Hoa Thám" },
  { entry: 3, name: "Hà Huy Tập, trước Trường Huỳnh Ngọc Huệ" },
  { entry: 4, name: "Nguyễn Đình Tựu, từ Hồ Tương đến Nguyễn Phước Thái" },
  { entry: 5, name: "Trường Chinh, trước Trường Nguyễn Đình Chiểu" },
  { entry: 9, name: "Ngã tư Huỳnh Ngọc Huệ – Trần Xuân Lê" },
  { entry: 10, name: "Kỳ Đồng, từ Hà Đông 1 đến Nguyễn Đức Trung" },
];

export const weatherSource = {
  name: "Open-Meteo · dự báo mô hình",
  url: "https://open-meteo.com/en/docs",
};

export const campusSource = {
  name: "Đại học Duy Tân · 254 Nguyễn Văn Linh",
  url: "https://duytan.edu.vn/co-so-dao-tao-hanh-chinh/co-so-1-254-nguyen-van-linh-quan-thanh-khe-thanh-pho-da-nang",
};

export const cityMonitoring = {
  name: "Theo dõi hiện trạng mưa, ngập qua Danang Smart City",
  url: "https://tralien.danang.gov.vn/chuyen-doi-so/cac-tinh-nang-ho-tro-ung-pho-thien-tai-tren-ung-dung-danang-smart-city-324820",
};
