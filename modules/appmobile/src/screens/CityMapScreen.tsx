import {getPosition} from '../utils/preciseLocation';
import Geo from 'react-native-geolocation-service';
import React, {useEffect,useRef,useState} from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import ScreenInsets from '../component/ScreenInsets';
import { WebView } from 'react-native-webview';
import env from '../config/env';
import type {StackScreen} from '../navigation/types';

const webMapUrl = (env as typeof env & { WEB_MAP_URL?: string }).WEB_MAP_URL
  ?? (__DEV__ ? 'http://localhost:4501/map' : 'https://greenedumap.io.vn/map');
export const webOrigin = webMapUrl.split('/').slice(0, 3).join('/');

export function CityWebView({uri, label, inline = false}: {uri: string; label: string; inline?: boolean}) {
  const view=useRef<WebView>(null);
  const busy=useRef(false);
  const tracking=useRef<number|null>(null);
  const active=useRef("");
  function stop(){
    active.current="";
    if(tracking.current!==null)Geo.clearWatch(tracking.current);
    tracking.current=null;
  }
  useEffect(()=>{
    const listener=AppState.addEventListener("change",state=>{
      if(state==="background"){
        if(active.current)view.current?.postMessage(JSON.stringify({id:active.current,error:true}));
        stop();
      }
    });
    return ()=>{listener.remove();stop();};
  },[]);
  const [attempt, setAttempt] = useState(0);
  const [httpError, setHttpError] = useState(false);
  if (httpError) return <View style={styles.center}>
    <Text>Không tải được {label}.</Text>
    <Pressable accessibilityRole="button" onPress={()=>{setHttpError(false);setAttempt(value=>value+1);}}><Text>Thử lại</Text></Pressable>
  </View>;
  const page = uri.split(/[?#]/)[0];
  const embeddedUri = `${uri.split("#")[0]}${uri.includes("?") ? "&" : "?"}embed=mobile` + (uri.includes("#")?"#"+uri.split("#")[1]:"");
  return (
    <WebView
      ref={view}
      nestedScrollEnabled={inline}
      accessibilityLabel={label}
      onHttpError={({nativeEvent})=>{
        if(inline && nativeEvent.url.split(/[?#]/)[0]===page) setHttpError(true);
      }}
      key={attempt}
      onLoadStart={stop}
      onMessage={async ({nativeEvent})=>{
        if(nativeEvent.url.split(/[?#]/)[0]!==webOrigin+'/map')return;
        if(nativeEvent.data==="navigation:stop"){stop();return;}
        if(/^navigation:[0-9]+$/.test(nativeEvent.data)){
          stop();
          const id=nativeEvent.data;
          active.current=id;
          const fail=()=>{if(active.current===id){view.current?.postMessage(JSON.stringify({id,error:true}));stop();}};
          try{
            const first=await getPosition();
            if(active.current!==id)return;
            if(first.mocked){fail();return;}
            view.current?.postMessage(JSON.stringify({id,fix:first}));
            tracking.current=Geo.watchPosition(({coords,timestamp,mocked})=>{
              if(mocked){fail();return;}
              if(active.current===id)view.current?.postMessage(JSON.stringify({id,fix:{...coords,timestamp}}));
            },fail,{enableHighAccuracy:true,forceLocationManager:true,distanceFilter:0,interval:3000,fastestInterval:1500});
          }catch{fail();}
          return;
        }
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

export const DirectionsScreen: StackScreen<'Directions'> = ({route,navigation})=><ScreenInsets style={{flex:1}}>
  <Pressable accessibilityRole="button" onPress={()=>navigation.goBack()} style={{padding:12}}><Text>‹ Quay lại GreenBot</Text></Pressable>
  <CityWebView uri={webOrigin+"/map#"+route.params.trip} label="bản đồ chỉ đường"/>
</ScreenInsets>;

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
