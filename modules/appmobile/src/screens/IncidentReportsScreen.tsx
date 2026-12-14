import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import {WebView} from "react-native-webview";
import {webOrigin} from "./CityMapScreen";
import { ActivityIndicator, Modal, Alert, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, } from 'react-native';
import 'react-native-get-random-values';
import {getPosition, type Fix} from '../utils/preciseLocation';
import { launchImageLibrary } from 'react-native-image-picker';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import ScreenInsets from '../component/ScreenInsets';
import type { StackScreen } from '../navigation/types';
import { authService } from '../services/authService';
import { theme } from '../theme/colors';
import api from '../utils/Api';

const endpoint = '/v1/user-data/incidents';
const categories = {
  traffic: 'Ùn tắc giao thông',
  rain: 'Mưa', flood: 'Ngập nước', waste: 'Rác thải', pollution: 'Ô nhiễm', infrastructure: 'Hạ tầng', other: 'Sự cố khác',
};
const categoryIcons = { traffic: 'car-multiple', rain: 'umbrella', flood: 'waves', waste: 'trash-can-outline', pollution: 'weather-windy', infrastructure: 'road-variant', other: 'alert-circle-outline' };
const severityLabels = { low: 'Nhẹ', moderate: 'Trung bình', high: 'Nghiêm trọng', critical: 'Rất nghiêm trọng' };
type Severity = keyof typeof severityLabels;
const severityColors: Record<Severity, string> = { low: '#65a30d', moderate: '#d97706', high: '#dc2626', critical: '#831843' };
const statusLabels = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối', archived: 'Đã gỡ' };
type Category = keyof typeof categories;
type Coordinates = { latitude: number; longitude: number; accuracy: number|null };
type LocationChoice = Fix | (Coordinates & {accuracy:null;timestamp:number;mocked:false});
const pickerUrl=webOrigin+'/incident-pin';
type Report = Coordinates & {
  id: string; category: Category; title: string; description: string; status: keyof typeof statusLabels;
  created_at: string; reason?: string;
  severity: Severity | null; has_photo: boolean;
};
type Page = { items: Report[]; has_more: boolean };
type IncidentNotification = {
  id: string;
  title: string;
  status: Exclude<keyof typeof statusLabels, 'pending'>;
  reason: string | null;
  created_at: string;
  read_at: string | null;
};
type NotificationPage = { items: IncidentNotification[]; unread: number; has_more: boolean };
const notificationPageSize = 30;

function reportId() {
  const { crypto } = globalThis as typeof globalThis & { crypto: { getRandomValues: (array: Uint8Array) => Uint8Array } };
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function withSession<T>(request: () => Promise<T>) {
  try {
    return await request();
  } catch (error) {
    if (!apiErrorIsUnauthorized(error)) throw error;
    await authService.refreshToken();
    return request();
  }
}

function apiErrorIsUnauthorized(error: unknown) {
  return (error as { response?: { status?: number } })?.response?.status === 401;
}

function showMessage(title: string, message: string) {
  Alert.alert(title, message, [
    {
      text: 'TIẾP TỤC',
      style: 'default',
    },
  ]);
}





function Button({ label, onPress, disabled, primary, icon, dot }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean; icon?: string; dot?: string }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={[styles.button, primary && styles.primary, disabled && styles.disabled]}>
    {icon && <Icon name={icon} size={20} color={primary ? '#fff' : '#0b5e3b'} />}
    {dot && <View style={[styles.dot, { backgroundColor: dot }]} />}
    <Text style={[styles.buttonText, primary && styles.white]}>{label}</Text>
  </Pressable>;
}

const IncidentReportsScreen: StackScreen<'IncidentReports'> = ({ navigation }) => {
  const [tab, setTab] = useState<'new' | 'mine' | 'notifications'>('new');
  const focused = useIsFocused();
  const [category, setCategory] = useState<Category>();
  const [severity, setSeverity] = useState<Severity>();
  const [photo, setPhoto] = useState<{ uri: string; base64: string }>();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [position, setPosition] = useState<LocationChoice>();
  const [picker,setPicker]=useState(false);
  const [candidate,setCandidate]=useState<LocationChoice>();
  const pinView=useRef<WebView>(null);
  function choosePin(){
    setCandidate(undefined);
    setPicker(true);
  }
  const [locating, setLocating] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [gpsError,setGpsError]=useState('');
  const [items, setItems] = useState<Report[]>([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<IncidentNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [notificationOffset, setNotificationOffset] = useState(0);
  const [moreNotifications, setMoreNotifications] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [markingRead, setMarkingRead] = useState<string>();
  const draft = useRef<string | undefined>(undefined);
  const listRequest = useRef<AbortController | undefined>(undefined);
  const notificationRequest = useRef<AbortController | undefined>(undefined);
  const inFlight = useRef(false);

  async function load(next = 0) {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setLoading(true);
    setError('');
    try {
      const { data } = await withSession(() => api.get<Page>(`${endpoint}/mine`, { params: { offset: next }, signal: controller.signal }));
      if (controller.signal.aborted) return;
      setItems(current => next === 0 ? data.items : [...current, ...data.items.filter(item => !current.some(old => old.id === item.id))]);
      setOffset(next);
      setMore(data.has_more);
    } catch {
      if (!controller.signal.aborted) setError('Chưa tải được lịch sử. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => () => listRequest.current?.abort(), []);

  const loadNotifications = useCallback(async (next = 0, badgeOnly = false, background = badgeOnly) => {
    if (background && notificationRequest.current) return;
    notificationRequest.current?.abort();
    const controller = new AbortController();
    notificationRequest.current = controller;
    if (!background) {
      setLoadingNotifications(true);
      setNotificationError('');
    }
    try {
      const { data } = await withSession(() => api.get<NotificationPage>(`${endpoint}/notifications`, {
        params: { offset: next, limit: badgeOnly ? 1 : notificationPageSize }, signal: controller.signal,
      }));
      if (controller.signal.aborted) return;
      setUnread(data.unread);
      if (badgeOnly) return;
      setNotificationError('');
      setNotifications(current => next === 0 ? data.items : [...current, ...data.items.filter(item => !current.some(old => old.id === item.id))]);
      setNotificationOffset(next);
      setMoreNotifications(data.has_more);
    } catch {
      if (!background && !controller.signal.aborted) setNotificationError('Chưa tải được thông báo. Hãy thử lại.');
    } finally {
      if (notificationRequest.current === controller) {
        notificationRequest.current = undefined;
        if (!background) setLoadingNotifications(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!focused) return;
    const showInbox = tab === 'notifications';
    void loadNotifications(0, !showInbox);
    return () => {
      notificationRequest.current?.abort();
      notificationRequest.current = undefined;
      setLoadingNotifications(false);
    };
  }, [focused, tab, loadNotifications]);

  useEffect(() => {
    if (!focused || markingRead) return;
    const badgeOnly = tab !== 'notifications' || notificationOffset > 0;
    const timer = setInterval(() => void loadNotifications(0, badgeOnly, true), 30_000);
    return () => clearInterval(timer);
  }, [focused, tab, notificationOffset, markingRead, loadNotifications]);

  async function markRead(id: string) {
    notificationRequest.current?.abort();
    notificationRequest.current = undefined;
    setLoadingNotifications(false);
    setMarkingRead(id);
    setNotificationError('');
    try {
      const { data } = await withSession(() => api.patch<{ read_at: string }>(`${endpoint}/notifications/${id}/read`));
      setNotifications(current => current.map(item => item.id === id ? { ...item, read_at: data.read_at } : item));
      void loadNotifications(0, true);
    } catch {
      setNotificationError('Chưa đánh dấu được thông báo. Hãy thử lại.');
    } finally {
      setMarkingRead(undefined);
    }
  }

  function confirmPin(pin:LocationChoice) {
    const unchanged=position && Math.abs(position.latitude-pin.latitude)<1e-8 && Math.abs(position.longitude-pin.longitude)<1e-8;
    setPosition(unchanged && position ? position : pin);
    setPicker(false);
    setCandidate(undefined);
    setError("");
    setGpsError("");
    setNotice("Đã xác nhận điểm sự cố.");
  }

  async function locate() {
    setLocating(true);
    setGpsError("");
    setNotice("");
    setError('');
    try {
      const fix=await getPosition();
      if(fix.mocked){
        setGpsError("GPS mô phỏng. Hãy dùng nút Chọn điểm trên bản đồ.");
      }else {
        setPosition(fix);
        setNotice("Đã lấy vị trí GPS hiện tại.");
      }
    }
    catch (error) {
      setGpsError(error instanceof Error ? error.message : 'Chưa lấy được vị trí.');
      if(position) setNotice("Chưa cập nhật được GPS. Vẫn giữ vị trí đã chọn trước đó.");
    }
    finally { setLocating(false); }
  }

  async function pickPhoto() {
    try {
      const result = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, includeBase64: true, quality: 0.7, maxWidth: 1000, maxHeight: 1000 });
      if (result.didCancel) return;
      const asset = result.assets?.[0];
      if (!asset?.uri || !asset.base64 || asset.base64.length > 900000) {
        setError('Chưa đọc được ảnh hoặc ảnh quá lớn. Hãy chọn ảnh khác.');
        return;
      }
      setPhoto({ uri: asset.uri, base64: asset.base64 });
      setError('');
    } catch {
      setError('Chưa mở được thư viện ảnh. Hãy thử lại.');
    }
  }

  async function submit() {
    if (inFlight.current) return;
    if (position?.mocked) {
      showMessage('Vị trí mô phỏng','Không dùng GPS mô phỏng để gửi báo cáo hiện trường.');
      return;
    }
    if (position && position.accuracy !== null && Math.abs(Date.now()-position.timestamp)>120000) {
      setNotice("");
      setGpsError("");
      setPosition(undefined);
      showMessage('Vị trí đã quá 2 phút','Hãy lấy lại vị trí GPS ngay tại nơi xảy ra sự cố.');
      return;
    }
    if (!position) {
      showMessage(
        'Chưa xác nhận vị trí',
        'Hãy lấy GPS hoặc ghim điểm trên bản đồ rồi xác nhận.',
      );
      return;
    }
    if (!category || !severity || !position || title.trim().length < 5 || description.trim().length < 10) {
      showMessage(
        'Thông tin không đầy đủ',
        'Vui lòng chọn loại và mức độ, xác nhận vị trí, và nhập tiêu đề từ 5 ký tự và mô tả từ 10 ký tự.',
      );
      return;
    }
    inFlight.current = true;
    setSending(true);
    setError('');
    try {
      const id = draft.current ?? (draft.current = reportId());
      const { data } = await withSession(() => api.post<Report>(endpoint, {
        id, category, severity, photo: photo?.base64, title: title.trim(), description: description.trim(), latitude:position.latitude, longitude:position.longitude, accuracy:position.accuracy, location_source:position.accuracy===null?"manual":"gps",
      }));
      draft.current = undefined;
      setTitle('');
      setDescription('');
      setNotice("");
      setGpsError("");
      setPosition(undefined);
      setCategory(undefined);
      setSeverity(undefined);
      setPhoto(undefined);
      setItems(current => [data, ...current.filter(item => item.id !== data.id)]);
      // setNotice('Đã gửi báo cáo. Kết quả duyệt sẽ xuất hiện trong mục Thông báo.');
      showMessage(
        'Gửi báo cáo thành công',
        'Báo cáo sự cố của bạn đã được gửi. Vui lòng chờ quản trị viên xét duyệt.',
      );
      setTab('mine');
      void load();
    } catch (error) {
      console.error('[INCIDENT] ERROR:', error);
      console.error('[INCIDENT] ERROR RESPONSE:', (error as any)?.response?.data);
      console.error('[INCIDENT] HTTP STATUS:', (error as any)?.response?.status);
      const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      // setError(apiErrorIsUnauthorized(error) ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'
      //   : typeof detail === 'string' ? detail : 'Chưa xác nhận được báo cáo. Hãy bấm gửi lại khi kết nối ổn định.');
      showMessage(
        'Gửi báo cáo thất bại',
        apiErrorIsUnauthorized(error)
          ? 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.'
          : typeof detail === 'string'
            ? detail
            : 'Chưa xác nhận được báo cáo. Hãy kiểm tra kết nối rồi thử lại.',
      );
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }

  return <ScreenInsets style={styles.screen}>
    <View style={styles.header}>
      <Button label="Quay lại Hành động" disabled={sending} onPress={() => navigation.goBack()} />
      <Text accessibilityRole="header" style={styles.title}>Báo cáo sự cố</Text>
      <View style={styles.row}>
        <Button label="Tạo báo cáo" primary={tab === 'new'} disabled={sending} onPress={() => { setTab('new'); setError(''); setNotice(''); }} />
        <Button label="Báo cáo của tôi" primary={tab === 'mine'} disabled={sending} onPress={() => { setTab('mine'); void load(); }} />
        <Button label={unread > 0 ? `Thông báo (${unread})` : 'Thông báo'} icon="bell-outline" primary={tab === 'notifications'} disabled={sending}
          onPress={() => { setTab('notifications'); setError(''); setNotice(''); }} />
      </View>
    </View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
      refreshControl={tab === 'mine' ? <RefreshControl refreshing={loading} onRefresh={() => void load()} />
        : tab === 'notifications' ? <RefreshControl refreshing={loadingNotifications} enabled={!markingRead} onRefresh={() => { if (!markingRead) void loadNotifications(); }} /> : undefined}>
      {tab !== 'notifications' && !!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {tab === 'new' ? <>
        <Text style={styles.body}>Chọn đúng nơi xảy ra sự cố. Trên LDPlayer, hãy ghim thủ công vì vị trí giả lập có thể khác vị trí thật. Tiêu đề, loại và vị trí sẽ hiện trên bản đồ sau khi quản trị viên duyệt.</Text>
        <Text style={styles.label}>Loại sự cố</Text>
        <View style={styles.row}>{Object.entries(categories).map(([key, label]) =>
          <Button key={key} label={label} icon={categoryIcons[key as Category]} primary={key === category} disabled={sending} onPress={() => setCategory(key as Category)} />
        )}</View>
        <Text style={styles.label}>Mức độ tại hiện trường</Text>
        <View style={styles.row}>{Object.entries(severityLabels).map(([key, label]) =>
          <Button key={key} label={label} dot={severityColors[key as Severity]} primary={key === severity} disabled={sending} onPress={() => setSeverity(key as Severity)} />
        )}</View>
        <Text style={styles.body}>Chọn theo ảnh hưởng quan sát được, từ ảnh hưởng nhỏ đến nguy hiểm tức thời.</Text>
        <TextInput accessibilityLabel="Tiêu đề sự cố" placeholder="Tiêu đề sự cố" maxLength={100} value={title} editable={!sending} onChangeText={setTitle} style={styles.input} />
        <TextInput accessibilityLabel="Mô tả sự cố" placeholder="Mô tả sự cố và dấu hiệu nhận biết" maxLength={1200} multiline value={description} editable={!sending} onChangeText={setDescription} style={[styles.input, styles.description]} />
        <Text style={styles.body}>Tránh ghi tên, số điện thoại hoặc thông tin riêng tư trong tiêu đề.</Text>
        <Button label={locating ? 'Đang đo GPS · tối đa 25 giây…' : 'Lấy vị trí GPS hiện tại'} disabled={locating || sending} onPress={() => void locate()} />
        <Button label="Chọn điểm trên bản đồ" disabled={locating || sending} onPress={choosePin} />
        {!!gpsError && <Text accessibilityRole="alert" style={styles.error}>{gpsError}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text>}
        {position && <Text accessibilityLiveRegion="polite" style={styles.body}>
          {position.accuracy===null?"Ghim thủ công":"GPS ±"+Math.ceil(position.accuracy)+" m"} · {position.latitude.toFixed(6)}, {position.longitude.toFixed(6)}
        </Text>}
        {picker && <Modal visible animationType="slide" onRequestClose={()=>setPicker(false)}>
          <ScreenInsets style={{flex:1}}>
            <Button label="Hủy chọn vị trí" onPress={()=>setPicker(false)} />
            <Text style={styles.body}>{position?.accuracy!=null?"Kiểm tra vị trí GPS. Nếu sai, hãy chuyển ghim đến đúng nơi xảy ra sự cố.":"Chọn đúng tuyến đường và phía đường nơi xảy ra sự cố."}</Text>
            <WebView ref={pinView} style={{flex:1}} source={{uri:pickerUrl}} allowFileAccess={false}
              mixedContentMode="never" setSupportMultipleWindows={false}
              onShouldStartLoadWithRequest={r=>r.url===pickerUrl || r.url==='about:blank'}
              onError={()=>{setPicker(false);setError("Không mở được bản đồ. Kiểm tra kết nối và thử lại.");}}
              onMessage={({nativeEvent})=>{
                if(nativeEvent.url!==pickerUrl)return;
                let payload;
                try{payload=JSON.parse(nativeEvent.data);}catch{return;}
                if(payload?.type==="ready" && position){
                  pinView.current?.postMessage(JSON.stringify({type:"initial",latitude:position.latitude,longitude:position.longitude}));
                  return;
                }
                if(payload?.type==="clear"){setCandidate(undefined);return;}
                if(payload?.type!=="selection" && payload?.type!=="confirm")return;
                const {latitude,longitude}=payload;
                if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>85||Math.abs(longitude)>180||(!latitude&&!longitude))return;
                const pin:LocationChoice={latitude,longitude,accuracy:null,mocked:false,timestamp:Date.now()};
                setCandidate(pin);
                if(payload.type==="confirm")confirmPin(pin);
              }}/>
            <View style={{padding:12,backgroundColor:"#fff"}}>
              <Button label="Xác nhận điểm sự cố" primary disabled={!candidate}
                onPress={()=>{if(candidate)confirmPin(candidate);}} />
            </View>
          </ScreenInsets>
        </Modal>}
        <Text style={styles.label}>Ảnh hiện trường (tùy chọn)</Text>
        <Text style={styles.body}>Tránh chụp rõ khuôn mặt hoặc thông tin riêng tư. Quản trị viên xem ảnh trước khi quyết định hiển thị.</Text>
        {photo && <Image source={{ uri: photo.uri }} accessibilityLabel="Xem trước ảnh hiện trường" resizeMode="contain" style={styles.photo} />}
        <View style={styles.row}>
          <Button label={photo ? 'Đổi ảnh' : 'Chọn ảnh hiện trường'} icon="image-plus" disabled={sending} onPress={() => void pickPhoto()} />
          {photo && <Button label="Bỏ ảnh" disabled={sending} onPress={() => setPhoto(undefined)} />}
        </View>
        <Button label={sending ? 'Đang gửi…' : 'Gửi báo cáo để duyệt'} primary disabled={sending || locating} onPress={() => void submit()} />
      </> : tab === 'mine' ? <>
        {loading && <ActivityIndicator color={theme.colors.primary} />}
        {!items.length && !loading && !error && <Text style={styles.body}>Bạn chưa gửi báo cáo nào.</Text>}
        {items.map(item => <View key={item.id} style={styles.card}>
          <Text style={styles.label}>{item.title}</Text>
          <Text style={styles.body}>{categories[item.category]} · {item.severity ? severityLabels[item.severity] : 'Chưa xếp mức'} · {statusLabels[item.status]}</Text>
          <Text style={styles.body}>{item.description}</Text>
          <Text style={styles.body}>{new Date(item.created_at).toLocaleString('vi-VN')}</Text>
          {!!item.reason && <Text style={styles.body}>Ghi chú duyệt · {item.reason}</Text>}
          {item.status === 'approved' && <Button label="Xem trên bản đồ" onPress={() => navigation.navigate('IncidentLocation', {
            latitude: item.latitude, longitude: item.longitude,
          })} />}
        </View>)}
        {more && <Button label="Xem thêm" disabled={loading} onPress={() => void load(offset + 50)} />}
        {error && <Button label="Tải lại lịch sử" onPress={() => void load()} />}
      </> : <>
        {loadingNotifications && <ActivityIndicator color={theme.colors.primary} />}
        {!!notificationError && <Text accessibilityRole="alert" style={styles.error}>{notificationError}</Text>}
        {!notifications.length && !loadingNotifications && !notificationError && <Text style={styles.body}>Bạn chưa có thông báo về kết quả duyệt.</Text>}
        {notifications.map(item => <View key={item.id} style={[styles.card, !item.read_at && styles.unread]}>
          <Text style={styles.label}>{statusLabels[item.status]}{!item.read_at && ' · Chưa đọc'}</Text>
          <Text style={styles.body}>{item.title}</Text>
          {!!item.reason && <Text style={styles.body}>Ghi chú duyệt · {item.reason}</Text>}
          <Text style={styles.body}>{new Date(item.created_at).toLocaleString('vi-VN')}</Text>
          {!item.read_at && <Button label="Đánh dấu đã đọc" disabled={!!markingRead || loadingNotifications} onPress={() => void markRead(item.id)} />}
        </View>)}
        {moreNotifications && <Button label="Xem thêm" disabled={loadingNotifications || !!markingRead} onPress={() => void loadNotifications(notificationOffset + notificationPageSize)} />}
        {notificationError && <Button label="Tải lại thông báo" onPress={() => void loadNotifications()} />}
      </>}
    </ScrollView>
  </ScreenInsets>;
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.white },
  header: { paddingHorizontal: 16, paddingVertical: 10, gap: 8, borderBottomWidth: 1, borderColor: theme.colors.border },
  title: { fontSize: 24, fontWeight: '700', color: theme.colors.text },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  body: { fontSize: 15, color: theme.colors.text, lineHeight: 22 },
  error: { color: '#b42318', fontSize: 15 },
  label: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  input: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, color: theme.colors.text },
  description: { minHeight: 96, textAlignVertical: 'top' },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 11, borderRadius: 10, backgroundColor: '#edf7f0' },
  photo: { height: 170, width: '100%', borderRadius: 10, backgroundColor: '#f1f5f4' },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: '#fff' },
  buttonText: { fontWeight: '600', color: '#0b5e3b' },
  primary: { backgroundColor: '#08744e' },
  white: { color: '#ffffff' },
  disabled: { opacity: 0.55 },
  card: { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: theme.colors.border, gap: 4 },
  unread: { backgroundColor: '#edf7f0', borderColor: '#80ba9a' },
});

export default IncidentReportsScreen;
