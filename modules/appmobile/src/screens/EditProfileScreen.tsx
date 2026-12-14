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

import React, {useState} from 'react';
import {ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput} from 'react-native';
import ScreenInsets from '../component/ScreenInsets';
import {useAuth} from '../contexts/AuthContext';
import type {StackScreen} from '../navigation/types';
import {authService} from '../services/authService';
import {theme} from '../theme/colors';

const EditProfileScreen: StackScreen<'EditProfile'> = ({navigation}) => {
  const {user, getCurrentUser} = useAuth();
  const [name, setName] = useState(user?.full_name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!user || saving) return;
    const fullName = name.trim();
    const phoneNumber = phone.trim();
    if (fullName.length < 2) {
      setError('Họ và tên cần ít nhất 2 ký tự.');
      return;
    }
    if (phoneNumber && !/^[0-9+().\-\s]{7,20}$/.test(phoneNumber)) {
      setError('Vui lòng kiểm tra số điện thoại.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await authService.updateProfile({full_name: fullName, phone: phoneNumber});
      await getCurrentUser();
      navigation.goBack();
    } catch {
      setError('Chưa lưu được hồ sơ. Vui lòng thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return <ScreenInsets style={styles.screen}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()}><Text style={styles.link}>Quay lại hồ sơ</Text></Pressable>
      <Text accessibilityRole="header" style={styles.title}>Chỉnh sửa hồ sơ</Text>
      <Text style={styles.label}>Email</Text>
      <Text style={styles.label}>{user?.email ?? 'Phiên đăng nhập đã kết thúc'}</Text>
      <Text style={styles.label}>Họ và tên</Text>
      <TextInput accessibilityLabel="Họ và tên" autoComplete="name" value={name} onChangeText={setName} style={styles.input} />
      <Text style={styles.label}>Số điện thoại</Text>
      <TextInput accessibilityLabel="Số điện thoại" autoComplete="tel" keyboardType="phone-pad" value={phone} onChangeText={setPhone} style={styles.input} />
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <Pressable disabled={saving || !user} accessibilityRole="button" onPress={() => void save()} style={styles.button}>
        {saving ? <ActivityIndicator color={theme.colors.white} /> : <Text style={styles.buttonText}>Lưu hồ sơ</Text>}
      </Pressable>
    </ScrollView>
  </ScreenInsets>;
};

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: theme.colors.white},
  content: {padding: 20, gap: 12},
  link: {color: theme.colors.primary, fontWeight: '600'},
  title: {fontSize: 26, fontWeight: '700', color: theme.colors.text},
  label: {fontSize: 16, color: theme.colors.text},
  input: {padding: 12, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, color: theme.colors.text},
  error: {color: '#b42318'},
  button: {alignItems: 'center', backgroundColor: theme.colors.primary, borderRadius: 8, padding: 14},
  buttonText: {color: theme.colors.white, fontWeight: '700'},
});
export default EditProfileScreen;
