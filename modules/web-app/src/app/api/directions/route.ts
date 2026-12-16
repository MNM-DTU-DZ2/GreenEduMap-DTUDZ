import { driveOSM, searchOSM } from "./osm";
import {cities,isCity} from "@/lib/city-map";

type Point={lat:number;lon:number};
type Place={position:Point;poi?:{name:string};address?:{freeformAddress:string}};
type Route={summary:{lengthInMeters:number;travelTimeInSeconds:number;trafficDelayInSeconds:number};
  legs:{points:{latitude:number;longitude:number}[]}[];
  guidance?:{instructions:{pointIndex:number;maneuver:string;street?:string;exitNumber?:number;message:string}[]}};
const turns: Record<string,string>={
  DEPART:"Xuất phát",ARRIVE:"Đến nơi",ARRIVE_LEFT:"Điểm đến bên trái",ARRIVE_RIGHT:"Điểm đến bên phải",
  TURN_LEFT:"Rẽ trái",TURN_RIGHT:"Rẽ phải",TURN_SLIGHT_LEFT:"Chếch trái",TURN_SLIGHT_RIGHT:"Chếch phải",
  TURN_SHARP_LEFT:"Rẽ gấp trái",TURN_SHARP_RIGHT:"Rẽ gấp phải",STRAIGHT:"Đi thẳng",KEEP_LEFT:"Giữ trái",
  KEEP_RIGHT:"Giữ phải",MAKE_UTURN:"Quay đầu",TAKE_EXIT:"Đi theo lối ra",ENTER_MOTORWAY:"Vào cao tốc",
  BEAR_LEFT:"Chếch trái",BEAR_RIGHT:"Chếch phải",FOLLOW:"Tiếp tục",WAYPOINT_LEFT:"Qua điểm bên trái",
  ROUNDABOUT_CROSS:"Qua vòng xuyến",ROUNDABOUT_LEFT:"Vòng xuyến hướng trái",ROUNDABOUT_RIGHT:"Vòng xuyến hướng phải"
};
function valid(p:Point){
  return p && Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&p.lat>=8&&p.lat<=23.6&&p.lon>=102&&p.lon<=110;
}
let windowStart=0,used=0;
async function tomtom(path:string,params:URLSearchParams){
  if(Date.now()-windowStart>60000){windowStart=Date.now();used=0;}
  if(++used>90)throw new Error("429");
  params.set("key",process.env.TOMTOM_API_KEY!.trim());
  const res=await fetch("https://api.tomtom.com/"+path+"?"+params,{cache:"no-store",signal:AbortSignal.timeout(12000),redirect:"error"});
  if(!res.ok) throw new Error(String(res.status));
  return res.json();
}
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(request:Request){
  const offline = !process.env.TOMTOM_API_KEY?.trim();
  if(!request.headers.get("content-type")?.includes("application/json"))return reply({error:"Cần JSON."},415);
  const body=await request.json().catch(()=>null);
  if(!body)return reply({error:"Thiếu thông tin."},400);
  if(offline && !body.report)return reply({error:"Chưa cấu hình TomTom."},503);
  try{
    if(typeof body.query==="string"){
      const q=body.query.trim();
      if(q.length<2||q.length>160||!isCity(body.city))return reply({error:"Nhập địa chỉ cụ thể hơn."},400);
      if(offline)return reply({places:(await searchOSM(q)).filter(valid)});
      const [lon,lat]=cities[body.city as keyof typeof cities].center;
      const params=new URLSearchParams({countrySet:"VN",limit:"6",lat:String(lat),lon:String(lon),language:"vi-VN"});
      const data=await tomtom("search/2/search/"+encodeURIComponent(q)+".json",params);
      return reply({places:(data.results as Place[]).filter(r=>valid(r.position)).map(r=>({...r.position,
        name:r.poi?.name||r.address?.freeformAddress||q,address:r.address?.freeformAddress||""}))});
    }
    const {from,to,mode}=body;
    if(!valid(from)||!valid(to)||!["car","motorcycle"].includes(mode))return reply({error:"Chọn hai điểm trong Việt Nam và phương tiện phù hợp."},400);
    if(offline){
      if(mode!=="car")return reply({error:"Chưa có định tuyến xe máy. Hãy thử ô tô."},503);
      return reply({routes:await driveOSM(from,to)});
    }
    const path="routing/1/calculateRoute/"+from.lat+","+from.lon+":"+to.lat+","+to.lon+"/json";
    const params=new URLSearchParams({traffic:"true",travelMode:mode,routeType:"fastest",maxAlternatives:"2",language:"vi-VN",instructionsType:"text"});
    if(mode==="motorcycle")params.set("avoid","motorways");
    const shortest=new URLSearchParams(params);
    shortest.set("routeType","shortest");
    shortest.set("maxAlternatives","0");
    const [fast,short]=await Promise.all([tomtom(path,params),body.report ? null : tomtom(path,shortest).catch(()=>null)]);
    const results:Route[]=[...fast.routes,...(short?.routes||[])];
    const routes=results.map(r=>{
      const points=r.legs.flatMap(l=>l.points.map(p=>[p.longitude,p.latitude]));
      const steps=(r.guidance?.instructions||[]).map(i=>({index:i.pointIndex,
        text:turns[i.maneuver]?[turns[i.maneuver],i.exitNumber?"lối ra "+i.exitNumber:"",i.street].filter(Boolean).join(" · "):i.message}));
      return {points,steps,meters:r.summary.lengthInMeters,seconds:r.summary.travelTimeInSeconds,delay:r.summary.trafficDelayInSeconds};
    }).filter(r=>r.points.length>1).sort((a,b)=>a.seconds-b.seconds||a.meters-b.meters);
    if(!routes.length)return reply({error:"Không tìm được đường phù hợp."},404);
    const unique=routes.filter((r,i)=>routes.findIndex(t=>t.meters===r.meters &&
      t.points.length===r.points.length && r.points.every((p,j)=>p[0]===t.points[j][0]&&p[1]===t.points[j][1]))===i);
    return reply({routes:unique,checked:Date.now(),hasShortest:!!short?.routes?.length});
  }catch(e){
    const code=e instanceof Error?e.message:"";
    return reply({error:code==="429"?"Đã đạt hạn mức. Thử lại sau một phút.":code==="400"?"Không tìm được tuyến. Kiểm tra địa chỉ hoặc phương tiện.":offline?"Không kết nối được dịch vụ bản đồ. Hãy thử lại.":"Không kết nối được TomTom. Hãy thử lại."},code==="429"?429:503);
  }
}
