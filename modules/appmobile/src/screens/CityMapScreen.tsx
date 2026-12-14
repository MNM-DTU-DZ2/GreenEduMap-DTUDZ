import {getPosition} from '../utils/preciseLocation';
import React, {useRef,useState} from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import ScreenInsets from '../component/ScreenInsets';
import { WebView } from 'react-native-webview';
import env from '../config/env';
import type {StackScreen} from '../navigation/types';

const webMapUrl = (env as typeof env & { WEB_MAP_URL?: string }).WEB_MAP_URL
  ?? (__DEV__ ? 'http://localhost:4501/map' : 'https://greenedumap.io.vn/map');
export const webOrigin = webMapUrl.split('/').slice(0, 3).join('/');

function CityWebView({uri, label}: {uri: string; label: string}) {
  const view=useRef<WebView>(null);
  const busy=useRef(false);
  const [attempt, setAttempt] = useState(0);
  const page = uri.split(/[?#]/)[0];
  const embeddedUri = `${uri.split("#")[0]}${uri.includes("?") ? "&" : "?"}embed=mobile`;
  return (
    <WebView
      ref={view}
      key={attempt}
      onMessage={async ({nativeEvent})=>{
        if(busy.current || nativeEvent.url.split(/[?#]/)[0]!==webOrigin+'/map' ||
          !/^gps:[0-9]+$/.test(nativeEvent.data)) return;
        busy.current=true;
        const id=nativeEvent.data;
        try{
          const fix=await getPosition();
          view.current?.postMessage(JSON.stringify({id,fix}));
        }catch(error){
          view.current?.postMessage(JSON.stringify({id,error:error instanceof Error?error.message:'Không lấy được GPS.'}));
        }finally{busy.current=false;}
      }}
      style={styles.web}
      source={{ uri: embeddedUri }}
      onShouldStartLoadWithRequest={request => request.url.split(/[?#]/)[0] === page || request.url === 'about:blank'}
      startInLoadingState
      allowFileAccess={false}
      mixedContentMode="never"
      setSupportMultipleWindows={false}
      renderLoading={() => <View style={styles.center}><ActivityIndicator /></View>}
      renderError={() => <View style={styles.center}>
        <Text>Không tải được {label}.</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)}><Text>Thử lại</Text></Pressable>
      </View>}
    />
  );
}

export default function CityMapScreen() {
  return <CityWebView uri={webMapUrl} label="bản đồ GreenEduMap" />;
}

export function CityActionsScreen({navigation}: {navigation: {goBack: () => void}}) {
  return <ScreenInsets style={{flex: 1}}>
    <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{padding: 14}}>
      <Text>Quay lại Hành động</Text>
    </Pressable>
    <CityWebView uri={`${webOrigin}/actions`} label="gợi ý theo khu vực" />
  </ScreenInsets>;
}

export const IncidentLocationScreen: StackScreen<'IncidentLocation'> = ({navigation, route}) => {
  const {latitude, longitude} = route.params;
  const uri = `${webOrigin}/map?lat=${latitude}&lng=${longitude}`;
  return <ScreenInsets style={{flex: 1}}>
    <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{padding: 14}}>
      <Text>Quay lại báo cáo</Text>
    </Pressable>
    <CityWebView uri={uri} label="vị trí báo cáo" />
  </ScreenInsets>;
};

const styles = StyleSheet.create({
  web: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
});
