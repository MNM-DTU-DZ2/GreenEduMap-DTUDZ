import {cities, type CityId} from "@/lib/city-map";
import {activeFlood} from "@/lib/flood-roads";
import type {PublicIncident} from "@/lib/incidents";
import {nearPath, samples, type Point, type Query} from "./query";

type Place = {lat:number;lon:number;name:string;address:string};
type Road = {points:Point[]; meters:number; seconds:number; delay?:number};
type Pin = {sample?:boolean;point:Point; label:string; warning?:boolean};
export type Report = {city:CityId; query:Query;path:Point[]; pins:Pin[]; content:string};

async function directions(body:object):Promise<{places:Place[];routes:Road[]}> {
  const result = await fetch("/api/directions",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({...body,report:true}),signal:AbortSignal.timeout(20000)});
  const data = await result.json();
  if(!result.ok) throw new Error(data.error);
  return data;
}

async function conditions(points:Point[], air:boolean) {
  const params = new URLSearchParams({
    longitude:points.map(p=>p[0].toFixed(4)).join(","),
    latitude:points.map(p=>p[1].toFixed(4)).join(","),
    current:air?"us_aqi,pm2_5":"temperature_2m,precipitation,relative_humidity_2m",
    timezone:"Asia/Ho_Chi_Minh"
  });
  const host = air?"air-quality-api.open-meteo.com/v1/air-quality":"api.open-meteo.com/v1/forecast";
  const res = await fetch("https://"+host+"?"+params,{signal:AbortSignal.timeout(10000)});
  if(!res.ok) throw new Error();
  const json = await res.json();
  const rows = Array.isArray(json)?json:[json];
  return points.map((_,i)=>{
    const c = rows[i]?.current;
    const time = c?.time?.slice(11,16);
    if(air) {
      const a = c?.us_aqi;
      if(!Number.isFinite(a)) return "Thiếu AQI";
      const level = a<=50?"tốt":a<=100?"trung bình":a<=150?"kém cho nhóm nhạy cảm":a<=200?"xấu":a<=300?"rất xấu":"nguy hại";
      return time+" · AQI Mỹ "+a+" ("+level+")"+(Number.isFinite(c.pm2_5)?" · PM₂.₅ "+c.pm2_5+" µg/m³":"");
    }
    if(!c) return "Thiếu thời tiết";
    const rain = !Number.isFinite(c.precipitation)?"thiếu dữ liệu mưa":c.precipitation>0?"mưa "+c.precipitation+" mm":"không ghi nhận mưa";
    return [time,Number.isFinite(c.temperature_2m)?c.temperature_2m+" °C":"",rain,Number.isFinite(c.relative_humidity_2m)?"ẩm "+c.relative_humidity_2m+"%":""].filter(Boolean).join(" · ");
  });
}

async function incidents(path:Point[], category:"traffic"|"flood") {
  const xs=path.map(p=>p[0]), ys=path.map(p=>p[1]);
  const params = new URLSearchParams({category,west:String(Math.min(...xs)-.011),east:String(Math.max(...xs)+.011),
    south:String(Math.min(...ys)-.011),north:String(Math.max(...ys)+.011)});
  const res = await fetch("/api/incidents/public?"+params,{cache:"no-store",signal:AbortSignal.timeout(9000)});
  if(!res.ok) throw new Error();
  const {items}:{items:PublicIncident[]} = await res.json();
  const radius = path.length===1?1000:250;
  const hits = items.filter(r=>{
    const age = Date.now()-Date.parse(r.created_at);
    return (category==="flood"?activeFlood(r):age>=0 && age<3600000) && nearPath([r.longitude,r.latitude],path,radius);
  });
  return {hits,radius,truncated:items.length>=500};
}

async function jams(path:Point[]) {
  const city=(Object.keys(cities) as CityId[]).find(id=>nearPath(cities[id].center,path,24000));
  if(!city)return null;
  const res=await fetch("/api/traffic?city="+city,{signal:AbortSignal.timeout(11000)});
  if(!res.ok)return null;
  type Jam={geometry:{type:"LineString";coordinates:Point[]}|{type:"Point";coordinates:Point};properties:{from?:string;to?:string}};
  const {items}:{items?:Jam[]}=await res.json();
  if(!items)return null;
  const pins:Pin[]=[];
  for(const {geometry,properties} of items){
    const coords=geometry.type==="Point"?[geometry.coordinates]:geometry.coordinates;
    const point=coords.find(p=>nearPath(p,path,path.length===1?1000:250));
    if(point)pins.push({point,warning:true,label:"Ùn tắc "+[properties.from,properties.to].filter(Boolean).join(" → ")});
  }
  return pins;
}

export async function report(q:Query):Promise<Report> {
  if(!q.places.length || q.places.some(p=>p.length<2)) throw new Error("Bạn muốn xem ở đâu? Hãy nhập tên khu vực hoặc tuyến từ A đến B.");
  const names=q.places.join(" ");
  const city=/hà nội/i.test(names)?"hanoi":/hồ chí minh|sài gòn|hcm/i.test(names)?"hcm":"danang";
  const places=await Promise.all(q.places.map(async query=>{
    const {places}=await directions({query,city});
    let place=places[0];
    const street=query.replace(/^\d+[a-z]?\s+/i,"");
    if(!place && street!==query) place=(await directions({query:street,city})).places[0];
    if(!place) throw new Error("Chưa tìm được “"+query+"”. Hãy thêm phường hoặc thành phố.");
    return place;
  }));
  const [from,to]=places;
  const road=to?(await directions({from,to,mode:q.motorcycle?"motorcycle":"car"})).routes[0]:undefined;
  if(to&&!road) throw new Error("Chưa tìm thấy đường nối hai địa điểm.");
  const path:Point[]=road?.points||[[from.lon,from.lat]];
  const points=samples(path);
  const region=(Object.keys(cities) as CityId[]).find(id=>nearPath(cities[id].center,path,id==="danang"?145000:75000));
  const lines=places.map((p,i)=>{
    const number=q.places[i].match(/^\d+[a-z]?\b/i)?.[0];
    const address=p.address||p.name;
    return number && !address.split(/\W+/).includes(number)?address+" (vị trí gần đúng, chưa xác nhận số nhà "+number+")":address;
  });
  if(road) lines.push((q.motorcycle?"Xe máy":"Ô tô")+" · "+(road.meters/1000).toFixed(1)+" km · khoảng "+Math.ceil(road.seconds/60)+" phút");
  if(q.traffic && road) lines.push(road.delay==null?"Chưa có dữ liệu độ trễ trực tiếp.":"Bản đồ ước tính chậm thêm "+Math.ceil(road.delay/60)+" phút do giao thông.");
  const pins:Pin[]=[];
  const [weather,air,flood,traffic,congestion]=await Promise.all([
    q.weather&&!region?conditions(points,false).catch(()=>null):null,
    q.air&&!region?conditions(points,true).catch(()=>null):null,
    q.flood?incidents(path,"flood").catch(()=>null):null,
    q.traffic?incidents(path,"traffic").catch(()=>null):null,
    q.traffic?jams(path).catch(()=>null):null
  ]);
  if(!region&&q.weather&&!weather) lines.push("Không tải được thời tiết.");
  if(!region&&q.air&&!air) lines.push("Không tải được chất lượng không khí.");
  if(weather||air) lines.push("Ước tính hiện tại tại các điểm đánh số · Open-Meteo"+(air?" / CAMS":""));
  points.forEach((point,i)=>{
    const name = !i? q.places[0]:i===points.length-1?q.places[1]:"";
    if(name||q.weather||q.air) pins.push({point,sample:!!region,label:[name,weather?.[i],air?.[i]].filter(Boolean).join(" · ")});
  });
  function addReports(data:typeof flood,label:string) {
    if(!data){lines.push("Không tải được phản ánh "+label+".");return;}
    lines.push("Trong "+data.radius+" m "+(road?"quanh tuyến":"quanh điểm đã chọn")+", có "+data.hits.length+" phản ánh "+label+" đã duyệt."+(data.truncated?" Nguồn giới hạn 500 tin.":""));
    for(const r of data.hits.slice(0,10)) pins.push({point:[r.longitude,r.latitude],label:(r.flood_road||r.title)+" · "+new Date(r.flood_confirmed_at||r.created_at).toLocaleString("vi-VN"),warning:true});
    if(data.hits.length>10)lines.push("Hiển thị 10 phản ánh đầu tiên.");
  }
  if(congestion){
    lines.push("Bản đồ chính ghi nhận "+congestion.length+" điểm ùn tắc gần vị trí trong vùng phủ dữ liệu đô thị."+(congestion.length>10?" Hiển thị 10 điểm đầu.":""));
    pins.push(...congestion.slice(0,10));
  } else if(q.traffic) lines.push("Chưa có dữ liệu điểm ùn tắc trực tiếp từ bản đồ chính.");
  if(q.flood)addReports(flood,"ngập trong 24 giờ");
  if(q.traffic)addReports(traffic,"kẹt xe trong 1 giờ");
  if(q.flood||q.traffic)lines.push("Phản ánh cộng đồng có thể chưa đầy đủ. Không có tin chưa đủ để kết luận đường thông thoáng.");
  return {city:region||city,query:q,path,pins,content:lines.join("\n")};
}
