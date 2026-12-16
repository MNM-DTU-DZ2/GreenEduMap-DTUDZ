import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {TextInput} from 'react-native';
import GreenBot from '../src/screens/GreenBotChatScreen';
import {CityWebView} from '../src/screens/CityMapScreen';

jest.mock('../src/component/ScreenInsets', () => 'Insets');
jest.mock('../src/screens/CityMapScreen', () => ({
  CityWebView: () => null,
  webOrigin: 'http://localhost:4501',
}));
jest.mock('../src/utils/Api', () => ({post: jest.fn()}));

jest.setTimeout(60000);
test('GreenBot embeds conditions, collapses old maps and preserves directions', async () => {
  jest.useFakeTimers();
  const navigation = {navigate: jest.fn()};
  let tree;
  try {
    await act(async () => {
      tree = renderer.create(<GreenBot navigation={navigation} />);
    });
    async function send(question) {
      await act(async () => tree.root.findByType(TextInput).props.onChangeText(question));
      const button = tree.root.find(node => node.props.accessibilityRole === "button" && typeof node.props.disabled === "boolean" && typeof node.props.onPress === "function");
      await act(async () => button.props.onPress());
    }
    for (const topic of ['mưa', 'ô nhiễm không khí', 'ngập lụt', 'kẹt xe']) {
      jest.advanceTimersByTime(100);
      const question = 'Từ Hòa Xuân đến 120 Hoàng Minh Thảo có '+topic+' không?';
      await send(question);
      expect(tree.root.findAllByType(CityWebView)).toHaveLength(1);
      expect(tree.root.findByType(CityWebView).props.uri).toBe(
        'http://localhost:4501/chat/report#'+encodeURIComponent(question),
      );
    }
    expect(navigation.navigate).not.toHaveBeenCalled();
    await send('Từ Hòa Xuân đến Cầu Rồng');
    expect(navigation.navigate).toHaveBeenCalledWith('Directions', expect.anything());
  } finally {
    await act(async () => tree?.unmount());
    jest.useRealTimers();
  }
});
