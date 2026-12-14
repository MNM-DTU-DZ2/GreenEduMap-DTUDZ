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

import React, {useRef, useState} from 'react';
import {Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import ScreenInsets from '../component/ScreenInsets';
import {useAuth} from '../contexts/AuthContext';
import type {StackScreen} from '../navigation/types';
import {theme} from '../theme/colors';

const categories = [
  {type: 'transport', name: 'Di chuyển', icon: 'bike', examples: ['Đi bộ', 'Đi xe đạp', 'Đi xe buýt']},
  {type: 'waste', name: 'Giảm rác', icon: 'recycle', examples: ['Dùng lại hộp hoặc túi', 'Phân loại rác tái chế']},
  {type: 'energy', name: 'Tiết kiệm điện', icon: 'lightning-bolt', examples: ['Tắt đèn khi rời phòng', 'Dùng ánh sáng tự nhiên']},
  {type: 'water', name: 'Tiết kiệm nước', icon: 'water', examples: ['Sửa chỗ rò nước', 'Khóa vòi khi không dùng']},
  {type: 'food', name: 'Thực phẩm', icon: 'food-apple', examples: ['Dùng hết thực phẩm đang có', 'Mang hộp đựng riêng']},
  {type: 'education', name: 'Học tập', icon: 'book-open-variant', examples: ['Học một bài về môi trường', 'Chia sẻ tài liệu học']},
  {type: 'community', name: 'Cộng đồng', icon: 'account-group', examples: ['Tham gia dọn rác', 'Chăm sóc cây xanh']},
] as const;

const ActionsScreen: StackScreen<'Actions'> = ({navigation}) => {
  const {environmentalImpact, addGreenAction} = useAuth();
  const [category, setCategory] = useState<typeof categories[number]>();
  const [saving, setSaving] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const savingRef = useRef(false);
  const actions = [...(environmentalImpact?.completedActions ?? [])].reverse();

  async function logAction(title: string) {
    if (!category || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await addGreenAction({type: category.type, title, description: '', carbonSaved: 0});
      setCategory(undefined);
    } catch {
      Alert.alert('Chưa lưu được hành động', 'Vui lòng thử lại.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <ScreenInsets style={styles.screen} bottom={false}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Hành động</Text>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate('IncidentReports')} style={styles.report}>
        <Icon name="map-marker-alert" size={26} color="#08744e" />
        <View style={styles.grow}>
          <Text style={styles.heading}>Báo cáo sự cố</Text>
          <Text style={styles.body}>Gửi vị trí GPS và theo dõi kết quả duyệt.</Text>
        </View>
        <Icon name="chevron-right" size={22} color="#08744e" />
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate('GreenBotChat')} style={styles.card}>
        <Text style={styles.heading}>Chat với GreenBot</Text>
        <Text style={styles.body}>Hỏi thời tiết, AQI và hành động xanh.</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate('CommunityActions')} style={styles.card}>
        <Text style={styles.heading}>Gợi ý theo khu vực</Text>
        <Text style={styles.body}>Xem gợi ý theo số liệu môi trường của thành phố.</Text>
      </Pressable>
      <Text accessibilityRole="header" style={styles.heading}>Nhật ký hành động xanh</Text>
      <Text style={styles.body}>{actions.length} việc đã ghi · Lưu trên thiết bị này</Text>
      <View style={styles.categories}>{categories.map(item => <Pressable key={item.type} accessibilityRole="button"
        style={styles.category} onPress={() => setCategory(item)}>
        <Icon name={item.icon} size={20} color={theme.colors.primary} /><Text style={styles.body}>{item.name}</Text>
      </Pressable>)}</View>
      <Text style={styles.heading}>Lịch sử hành động</Text>
      {!actions.length && <Text style={styles.body}>Chưa có hành động nào.</Text>}
      {actions.slice(0, showAll ? undefined : 5).map(item => <View key={item.id} style={styles.card}>
        <Text style={styles.heading}>{item.title}</Text>
        <Text style={styles.body}>{new Date(item.completedAt).toLocaleString('vi-VN')}</Text>
      </View>)}
      {actions.length > 5 && <Pressable accessibilityRole="button" onPress={() => setShowAll(value => !value)}>
        <Text style={styles.link}>{showAll ? 'Thu gọn' : 'Xem toàn bộ lịch sử'}</Text>
      </Pressable>}
    </ScrollView>
    <Modal visible={Boolean(category)} animationType="slide" onRequestClose={() => {if (!saving) setCategory(undefined);}}>
      <ScreenInsets style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.title}>{category?.name}</Text>
          <Text style={styles.body}>Chọn việc bạn đã thực hiện.</Text>
          {category?.examples.map(title => <Pressable key={title} accessibilityRole="button" disabled={saving}
            style={styles.card} onPress={() => void logAction(title)}><Text style={styles.body}>{title}</Text></Pressable>)}
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setCategory(undefined)}>
            <Text style={styles.link}>Quay lại</Text>
          </Pressable>
        </ScrollView>
      </ScreenInsets>
    </Modal>
  </ScreenInsets>;
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: theme.colors.white},
  content: {padding: 16, gap: 12},
  title: {fontSize: 26, fontWeight: '700', color: theme.colors.text},
  heading: {fontSize: 17, fontWeight: '700', color: theme.colors.text},
  body: {fontSize: 15, color: theme.colors.text, lineHeight: 22},
  report: {flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: '#e6f5ee'},
  card: {padding: 13, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 12, gap: 4},
  categories: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  category: {flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#f1f5f4', borderRadius: 8, padding: 10},
  grow: {flex: 1},
  link: {fontWeight: '600', color: theme.colors.primary},
});
export default ActionsScreen;
