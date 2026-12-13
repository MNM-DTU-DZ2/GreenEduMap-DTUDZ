/*
 * GreenEduMap-DTUDZ - Open Data Platform for Green Urban Development
 * Copyright (C) 2025 DTU-DZ2 Team
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see <https://www.gnu.org/licenses/>.
 */

import React, {useEffect, useState} from 'react';
import {ActivityIndicator, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View} from 'react-native';
import ScreenInsets from '../component/ScreenInsets';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import api from '../utils/Api';
import {theme} from '../theme/colors';

type Course = {
  id: string;
  title: string;
  description: string | null;
  category: string;
  duration_weeks?: number | null;
  is_public: boolean;
};

type BasicCourse = {
  id: string; title: string; description: string; minutes: number;
  lessons: Array<{title: string; body: string}>; source: {label: string; url: string};
};
const basicCourses: BasicCourse[] = [
  {
    id: 'waste-basics', title: 'Giảm rác và phân loại tại nguồn', minutes: 8,
    description: 'Nhận biết đồ có thể dùng lại và chuẩn bị rác tái chế đúng cách.',
    lessons: [
      {title: 'Giảm rác trước khi phân loại', body: 'Lập danh sách đồ thật sự cần. Mang túi hoặc hộp dùng lại. Kiểm tra đồ hỏng có thể sửa hoặc cho người khác sử dụng trước khi bỏ.'},
      {title: 'Phân loại theo nơi tiếp nhận', body: 'Xem danh mục của đơn vị thu gom địa phương. Tách giấy, kim loại và nhựa được chấp nhận. Đổ hết chất lỏng và giữ vật liệu sạch, khô theo hướng dẫn thu gom.'},
      {title: 'Thực hành', body: 'Chọn ba món bạn thường bỏ sau một ngày. Với mỗi món, ghi một cách giảm, dùng lại hoặc chuyển đến điểm thu gom phù hợp.'},
    ],
    source: {label: 'US EPA · Kiến thức cơ bản về tái chế', url: 'https://www.epa.gov/recycle/recycling-basics-and-benefits'},
  },
  {
    id: 'aqi-basics', title: 'Đọc chỉ số chất lượng không khí AQI', minutes: 7,
    description: 'Hiểu ý nghĩa các mức AQI và đọc mốc thời gian trên bản đồ.',
    lessons: [
      {title: 'AQI dùng để làm gì?', body: 'Chỉ số AQI biểu thị mức độ đáng lo về chất lượng không khí. Theo thang Hoa Kỳ, 0–50 là mức tốt, 51–100 là mức trung bình, và từ 101 nhóm nhạy cảm có thể bị ảnh hưởng trước.'},
      {title: 'Đọc một giá trị trên bản đồ', body: 'Mở lớp AQI, đọc giá trị, giờ và tên nguồn cùng nhau. Khi nguồn là mô hình, hãy xem đó là ước tính cho khu vực và lưu ý độ phân giải khi so sánh hai vị trí gần nhau.'},
      {title: 'Thực hành', body: 'Chọn hai khu vực và ghi lại AQI cùng thời điểm. Với giá trị 110, xác định nhóm nào cần chú ý trước và kiểm tra xem dữ liệu đến từ mô hình hay trạm đo.'},
    ],
    source: {label: 'AirNow · AQI Basics', url: 'https://www.airnow.gov/aqi/aqi-basics/'},
  },
  {
    id: 'water-basics', title: 'Tiết kiệm nước và phát hiện rò rỉ', minutes: 6,
    description: 'Tìm dấu hiệu rò nước ở nhà hoặc trường và biết cách báo đúng chỗ.',
    lessons: [
      {title: 'Nhận biết dấu hiệu', body: 'Quan sát vòi nhỏ giọt, mặt ngoài khớp nối bị ướt và bồn cầu tiếp tục chảy sau khi két đã đầy. Ghi vị trí và thời điểm quan sát được.'},
      {title: 'Kiểm tra với đồng hồ nước', body: 'Nếu được phép tiếp cận đồng hồ, ghi số trước và sau khoảng hai giờ không sử dụng nước. Số thay đổi có thể là dấu hiệu cần kiểm tra rò rỉ.'},
      {title: 'Thực hành', body: 'Kiểm tra một vòi hoặc khu vệ sinh. Nếu thấy rò, ghi ngắn gọn vị trí, dấu hiệu và báo người phụ trách bảo trì.'},
    ],
    source: {label: 'US EPA WaterSense · Phát hiện rò rỉ', url: 'https://www.epa.gov/watersense/fix-leak-week'},
  },
];

export default function LearnScreen() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selected, setSelected] = useState<BasicCourse | Course>();

  useEffect(() => {
    if (status !== 'loading') return;
    const controller = new AbortController();
    Promise.allSettled([
      api.get<Course[]>('/v1/green-courses', {signal: controller.signal}),
      api.get<Array<Course & {lessons: string[]}>>('/v1/user-data/published-courses', {signal: controller.signal}),
    ]).then(([legacy, school]) => {
      if (controller.signal.aborted) return;
      if (legacy.status === 'rejected' && school.status === 'rejected') throw new Error();
      const published = school.status === 'fulfilled' ? school.value.data.map(({lessons, ...entry}) => ({
        ...entry, is_public: true, description: [entry.description, ...lessons.map((body, i) => 'Bài ' + (i + 1) + '\n' + body)].join('\n\n'),
      })) : [];
      setCourses([...published, ...(legacy.status === 'fulfilled' ? legacy.value.data.filter(course => course.is_public) : [])]);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => controller.abort();
  }, [status]);

  const card = (item: BasicCourse | Course) => (
    <Pressable key={item.id} accessibilityRole="button" onPress={() => setSelected(item)} style={styles.card}>
      <Icon name="book-open-variant" color={theme.colors.primary} size={24} />
      <View style={styles.cardContent}>
        <Text style={styles.cardTitle}>{item.title}</Text>
        {'minutes' in item && <Text style={styles.meta}>{item.lessons.length} bài · khoảng {item.minutes} phút</Text>}
      </View>
      <Icon name="chevron-right" color={theme.colors.textLight} size={20} />
    </Pressable>
  );

  return <ScreenInsets style={styles.screen} bottom={false}>
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={() => setStatus('loading')} />}>
      <Text accessibilityRole="header" style={styles.title}>Học tập</Text>
      {basicCourses.map(card)}
      {!!courses.length && <Text style={styles.heading}>Khóa học từ các trường</Text>}
      {status === 'loading' && <ActivityIndicator color={theme.colors.primary} />}
      {status === 'error' && <Pressable accessibilityRole="button" onPress={() => setStatus('loading')} style={styles.card}>
        <Text style={styles.cardTitle}>Chưa tải được khóa học. Thử lại</Text>
      </Pressable>}
      {status === 'ready' && courses.map(card)}
    </ScrollView>
    <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(undefined)}>
      <ScreenInsets style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Pressable accessibilityRole="button" onPress={() => setSelected(undefined)}><Text style={styles.close}>Quay lại</Text></Pressable>
          <Text accessibilityRole="header" style={styles.title}>{selected?.title}</Text>
          {selected && 'duration_weeks' in selected && selected.duration_weeks != null && <Text style={styles.body}>{selected.duration_weeks} tuần</Text>}
          <Text style={styles.body}>{selected?.description || 'Chưa có mô tả.'}</Text>
          {selected && 'lessons' in selected && <>
            {selected.lessons.map(lesson => <View key={lesson.title} style={styles.lesson}>
              <Text style={styles.heading}>{lesson.title}</Text>
              <Text style={styles.body}>{lesson.body}</Text>
            </View>)}
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(selected.source.url)}>
              <Text style={styles.close}>Nguồn · {selected.source.label}</Text>
            </Pressable>
          </>}
        </ScrollView>
      </ScreenInsets>
    </Modal>
  </ScreenInsets>;
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: theme.colors.white},
  content: {padding: 20, gap: 12},
  title: {fontSize: 26, fontWeight: '700', color: theme.colors.text},
  heading: {marginTop: 10, fontSize: 18, fontWeight: '700', color: theme.colors.text},
  card: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderColor: theme.colors.border, borderWidth: 1, borderRadius: 12},
  cardContent: {flex: 1, gap: 4},
  cardTitle: {fontSize: 16, fontWeight: '600', color: theme.colors.text},
  meta: {fontSize: 13, color: theme.colors.textLight},
  lesson: {gap: 4},
  body: {fontSize: 16, lineHeight: 24, color: theme.colors.text},
  close: {paddingVertical: 10, color: theme.colors.primary, fontWeight: '700'},
});
