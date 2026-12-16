import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import ScreenInsets from '../component/ScreenInsets';
import type { StackScreen } from '../navigation/types';
import api from '../utils/Api';
import { theme } from '../theme/colors';

import { directionRequest } from '../utils/directionRequest';

import { CityWebView, webOrigin } from './CityMapScreen';
import { parseReport } from '../../../web-app/src/app/chat/query';

type Message = {
  question?: string;
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
};

const GreenBotChatScreen: StackScreen<'GreenBotChat'> = ({ navigation }) => {
  const [expanded, setExpanded] = useState<string>();
  const { height } = useWindowDimensions();
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content:
        'Xin chào! Tôi là GreenBot, trợ lý AI của bạn về môi trường và phát triển bền vững. Tôi có thể giúp bạn với các câu hỏi về hành động xanh, dữ liệu môi trường và ý tưởng phát triển bền vững.\n\n' +
        'Thử hỏi “Thời tiết ở Hòa Xuân thế nào?” hoặc “Từ Hòa Xuân đến 120 Hoàng Minh Thảo có kẹt xe không?” để xem bản đồ ngay trong chat.',
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState('');
  const [routing, setRouting] = useState(false);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  async function send() {
    const message = input.trim();
    if (!message || loading) return;

    const query = parseReport(message);
    const trip = !query && directionRequest(message, routing);
    if (trip) {
      navigation.navigate('Directions', { trip });
      return;
    }
    setMessages(current => [
      ...current,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        content: message,
        timestamp: new Date(),
      },
    ]);
    setInput('');
    setLoading(true);
    try {
      if (query) {
        Keyboard.dismiss();
        setRouting(false);
        const id = 'map-' + Date.now();
        const valid =
          query.places.length > 0 && query.places.every(p => p.length >= 2);
        setMessages(current => [
          ...current,
          {
            id,
            role: 'assistant',
            content: valid
              ? 'Bản đồ GreenEduMap'
              : 'Bạn muốn xem ở đâu? Hãy nhập tên khu vực hoặc tuyến từ A đến B.',
            question: valid ? message : undefined,
            timestamp: new Date(),
          },
        ]);
        if (valid) setExpanded(id);
        return;
      }
      const { data } = await api.post('/v1/ai/chat', { message });
      setMessages(current => [
        ...current,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.reply || 'GreenBot chưa có câu trả lời.',
          timestamp: new Date(),
        },
      ]);
    } catch {
      setMessages(current => [
        ...current,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content:
            'GreenBot tạm thời không phản hồi. Hãy kiểm tra kết nối rồi thử lại.',
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    }
  }

  return (
    <ScreenInsets style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.back}>Quay lại</Text>
        </Pressable>
        <Text style={styles.title}>GreenBot</Text>
      </View>
      <KeyboardAvoidingView
        style={styles.body}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          ref={scrollRef}
          contentContainerStyle={styles.messages}
        >
          {messages.map(message => (
            <View
              key={message.id}
              style={[
                styles.message,
                message.question ? styles.report : null,
                message.role === 'user' ? styles.user : styles.assistant,
              ]}
            >
              {message.question ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: expanded === message.id }}
                    style={styles.toggle}
                    onPress={() =>
                      setExpanded(current =>
                        current === message.id ? undefined : message.id,
                      )
                    }
                  >
                    <Text style={styles.back}>{message.content}</Text>
                    <Text style={styles.back}>
                      {expanded === message.id ? 'Thu gọn' : 'Xem lại'}
                    </Text>
                  </Pressable>
                  {expanded === message.id && (
                    <View
                      style={[
                        styles.frame,
                        { height: Math.max(260, Math.min(540, height * 0.55)) },
                      ]}
                    >
                      <CityWebView
                        inline
                        label="báo cáo bản đồ"
                        uri={
                          webOrigin +
                          '/chat/report#' +
                          encodeURIComponent(message.question)
                        }
                      />
                    </View>
                  )}
                </>
              ) : (
                <Text
                  style={[
                    styles.messageText,
                    message.role === 'user' && styles.userText,
                  ]}
                >
                  {message.content}
                </Text>
              )}
            </View>
          ))}
          {loading && <ActivityIndicator color={theme.colors.primary} />}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          onPress={() => setRouting(!routing)}
          style={{ padding: 10 }}
        >
          <Text style={styles.back}>
            {routing ? 'Đang tìm đường · Hủy' : 'Chỉ đường'}
          </Text>
        </Pressable>
        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={
              routing
                ? 'Nhập điểm đến hoặc từ A đến B'
                : 'Hỏi GreenBot hoặc chỉ đường đến…'
            }
            style={styles.input}
            editable={!loading}
            multiline
          />
          <Pressable
            accessibilityRole="button"
            disabled={!input.trim() || loading}
            onPress={() => void send()}
            style={[styles.send, (!input.trim() || loading) && styles.disabled]}
          >
            <Text style={styles.sendText}>Gửi</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </ScreenInsets>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1 },
  report: { width: '100%', maxWidth: '100%', padding: 4 },
  frame: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#fff' },
  toggle: {
    minHeight: 44,
    paddingHorizontal: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  screen: { flex: 1, backgroundColor: theme.colors.white },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  back: { color: theme.colors.primary, fontWeight: '700' },
  title: { fontSize: 20, fontWeight: '700', color: theme.colors.text },
  messages: { padding: 16, gap: 10, flexGrow: 1 },
  message: { maxWidth: '82%', padding: 12, borderRadius: 12 },
  user: { alignSelf: 'flex-end', backgroundColor: theme.colors.primary },
  assistant: {
    alignSelf: 'flex-start',
    backgroundColor: '#f1f5f4',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  messageText: { fontSize: 15, lineHeight: 22, color: theme.colors.text },
  userText: { color: '#fff' },
  composer: {
    padding: 12,
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    color: theme.colors.text,
  },
  send: {
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: theme.colors.primary,
  },
  disabled: { opacity: 0.5 },
  sendText: { color: '#fff', fontWeight: '700' },
});

export default GreenBotChatScreen;
