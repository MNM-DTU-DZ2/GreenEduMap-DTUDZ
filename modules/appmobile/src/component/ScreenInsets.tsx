import React from 'react';
import {View, type ViewProps} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

// Read insets in JS to avoid the native SafeAreaView padding assertion on Android.
export default function ScreenInsets({style, bottom = true, ...props}: ViewProps & {bottom?: boolean}) {
  const insets = useSafeAreaInsets();
  return <View {...props} style={[style, {
    paddingTop: insets.top,
    paddingBottom: bottom ? insets.bottom : 0,
    paddingLeft: insets.left,
    paddingRight: insets.right,
  }]} />;
}
