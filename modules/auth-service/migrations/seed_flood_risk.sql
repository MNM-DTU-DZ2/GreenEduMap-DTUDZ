-- GreenEduMap-DTUDZ - Thanh Khe baseline flood-risk seed
-- Source: UBND TP Da Nang, Decision 1657, Appendix VIa

DELETE FROM user_contributions
WHERE type = 'incident_report'
  AND data->>'record_type' = 'baseline_risk';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Nguyễn Văn Linh – Hàm Nghi',
       'Danh mục ngập nền Thanh Khê theo Quyết định 1657 và Phụ lục VIa.',
       ST_GeogFromText('SRID=4326;POINT(108.2104 16.0614)'), 16.0614, 108.2104,
       'Nguyễn Văn Linh – Hàm Nghi, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Nguyễn Văn Linh – Hàm Nghi","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Lê Duẩn',
       'Lê Duẩn từ Ống Ích Khiêm đến Hoàng Hoa Thám thuộc danh mục ngập nền Thanh Khê.',
       ST_GeogFromText('SRID=4326;POINT(108.2140 16.0687)'), 16.0687, 108.2140,
       'Lê Duẩn, từ Ống Ích Khiêm đến Hoàng Hoa Thám, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Lê Duẩn, từ Ống Ích Khiêm đến Hoàng Hoa Thám","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Hà Huy Tập',
       'Vị trí trước Trường Huỳnh Ngọc Huệ thuộc danh mục ngập nền Thanh Khê.',
       ST_GeogFromText('SRID=4326;POINT(108.2075 16.0642)'), 16.0642, 108.2075,
       'Hà Huy Tập, trước Trường Huỳnh Ngọc Huệ, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Hà Huy Tập, trước Trường Huỳnh Ngọc Huệ","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Nguyễn Đình Tựu',
       'Tuyến từ Hồ Tương đến Nguyễn Phước Thái thuộc danh mục ngập nền Thanh Khê.',
       ST_GeogFromText('SRID=4326;POINT(108.1840 16.0700)'), 16.0700, 108.1840,
       'Nguyễn Đình Tựu, từ Hồ Tương đến Nguyễn Phước Thái, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Nguyễn Đình Tựu, từ Hồ Tương đến Nguyễn Phước Thái","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Trường Chinh',
       'Vị trí trước Trường Nguyễn Đình Chiểu thuộc danh mục ngập nền Thanh Khê.',
       ST_GeogFromText('SRID=4326;POINT(108.1875 16.0618)'), 16.0618, 108.1875,
       'Trường Chinh, trước Trường Nguyễn Đình Chiểu, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Trường Chinh, trước Trường Nguyễn Đình Chiểu","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Ngã tư Huỳnh Ngọc Huệ – Trần Xuân Lê',
       'Ngã tư thuộc danh mục ngập nền Thanh Khê theo Quyết định 1657.',
       ST_GeogFromText('SRID=4326;POINT(108.2020 16.0680)'), 16.0680, 108.2020,
       'Ngã tư Huỳnh Ngọc Huệ – Trần Xuân Lê, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Ngã tư Huỳnh Ngọc Huệ – Trần Xuân Lê","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';

INSERT INTO user_contributions (
    id, user_id, type, title, description, location, latitude, longitude,
    address, status, is_public, data, reviewed_at, created_at, updated_at
)
SELECT gen_random_uuid(), u.id, 'incident_report',
       'Nguy cơ ngập - Kỳ Đồng',
       'Tuyến Kỳ Đồng từ Hà Đông 1 đến Nguyễn Đức Trung thuộc danh mục ngập nền Thanh Khê.',
       ST_GeogFromText('SRID=4326;POINT(108.1960 16.0710)'), 16.0710, 108.1960,
       'Kỳ Đồng, từ Hà Đông 1 đến Nguyễn Đức Trung, Phường Thanh Khê, Đà Nẵng',
       'approved', true,
       '{"category":"flood","severity":"moderate","accuracy":100,"flood_road":"Kỳ Đồng, từ Hà Đông 1 đến Nguyễn Đức Trung","record_type":"baseline_risk","source":"UBND TP Đà Nẵng - Quyết định 1657 - Phụ lục VIa","has_photo":false}'::jsonb,
       NOW(), NOW(), NOW()
FROM users u WHERE u.email = 'volunteer1@gmail.com';
