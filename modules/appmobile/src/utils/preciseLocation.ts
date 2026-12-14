import {PermissionsAndroid, Platform} from 'react-native';
import Geolocation from 'react-native-geolocation-service';

export type Fix = {latitude:number; longitude:number; accuracy:number; timestamp:number; mocked:boolean};

export async function getPosition(): Promise<Fix> {
  const denied='Hãy bật quyền Vị trí chính xác cho GreenEduMap trong cài đặt.';
  if (Platform.OS==='android') {
    const fine=PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
    if (!await PermissionsAndroid.check(fine)) {
      const granted=await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,fine]);
      if(granted[fine]!==PermissionsAndroid.RESULTS.GRANTED) throw new Error(denied);
    }
  } else if(await Geolocation.requestAuthorization('whenInUse')!=='granted') throw new Error(denied);

  return new Promise<Fix>((resolve,reject)=>{
    let best:Fix|undefined;
    let watch:number|undefined;
    let done=false;
    let zeroAccuracy=0;
    const finish=(error?:string)=>{
      if(done) return;
      done=true;
      clearTimeout(timer);
      if(watch!==undefined) Geolocation.clearWatch(watch);
      if(!error && best && best.accuracy<=30 && Math.abs(Date.now()-best.timestamp)<=15000) resolve(best);
      else reject(new Error(error || (best?'GPS chưa đạt sai số tối đa 30 m hoặc mẫu đã cũ.':'Chưa nhận được tín hiệu GPS.')+' Hãy ra nơi thoáng và thử lại.'));
    };
    const timer=setTimeout(()=>finish(),25000);
    try {
      watch=Geolocation.watchPosition(({coords,timestamp,mocked})=>{
        const {latitude,longitude,accuracy}=coords;
        if(!best && accuracy===0 && (mocked || ++zeroAccuracy>=3)){
          finish("Thiết bị không báo sai số GPS hợp lệ. Hãy chọn điểm trên bản đồ.");
          return;
        }
        if(![latitude,longitude,accuracy,timestamp].every(Number.isFinite) ||
          Math.abs(latitude)>90 || Math.abs(longitude)>180 || (latitude===0 && longitude===0) ||
          accuracy<=0 || Math.abs(Date.now()-timestamp)>10000) return;
        if(!best || accuracy<=best.accuracy || Date.now()-best.timestamp>10000)
          best={latitude,longitude,accuracy,timestamp,mocked:!!mocked};
        if(best.accuracy<=12) finish();
      },error=>finish(error.code===1?denied:'Không nhận được vị trí. Kiểm tra GPS của thiết bị rồi thử lại.'),{
        enableHighAccuracy:true,accuracy:{android:'high',ios:'best'},distanceFilter:0,
        interval:1000,fastestInterval:500,forceLocationManager:Platform.OS==='android',
      });
      if(done) Geolocation.clearWatch(watch);
    } catch {finish('Không khởi động được GPS. Kiểm tra cài đặt vị trí.');}
  });
}
