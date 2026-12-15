"use client";
import {useEffect,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import {cities,type CityId} from "@/lib/city-map";
import type {Fix} from "./GpsButton";

type Place={lat:number;lon:number;name:string;address:string};
type Route={points:[number,number][];steps:{index:number;text:string}[];seconds:number;meters:number;delay:number};
type Side="from"|"to";
type Trip={routes:Route[];checked:number;hasShortest:boolean};
const km=(m:number)=>m<1000?Math.round(m)+" m":(m/1000).toFixed(1)+" km";
const mins=(s:number)=>Math.ceil(s/60)+" phút";
const gpsPlace=(p:Fix):Place=>({lat:p.latitude,lon:p.longitude,name:"Vị trí GPS",address:""});
async function api(body:object,signal:AbortSignal){
  const r=await fetch("/api/directions",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal,cache:"no-store"});
  const data=await r.json();
  if(!r.ok)throw new Error(data.error||"Không tải được lộ trình.");
  return data;
}

function nearest(p:Place,points:Route["points"]){
  const scale=Math.cos(p.lat*Math.PI/180);
  let distance=Infinity,index=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    const x=(a[0]-p.lon)*scale,y=a[1]-p.lat,dx=(b[0]-a[0])*scale,dy=b[1]-a[1];
    const t=Math.min(1,Math.max(0,-(x*dx+y*dy)/(dx*dx+dy*dy||1)));
    const d=Math.hypot(x+t*dx,y+t*dy)*111320;
    if(d<distance){distance=d;index=i-1+t;}
  }
  return {index,distance};
}

export default function Directions({map,city,changeCity,gps,hidden}:{map:maplibregl.Map;city:CityId;changeCity:(id:CityId)=>void;gps:Fix|null;hidden:boolean}){
  const [open,setOpen]=useState(false);
  const [small,setSmall]=useState(false);
  const [mode,setMode]=useState("car");
  const [query,setQuery]=useState({from:"",to:""});
  const [from,setFrom]=useState<Place>();
  const [to,setTo]=useState<Place>();
  const [choices,setChoices]=useState<{side:Side;places:Place[]}>();
  const [trip,setTrip]=useState<Trip>();
  const [selected,setSelected]=useState(0);
  const [status,setStatus]=useState("");
  const [tracking,setTracking]=useState(false);
  const [live,setLive]=useState<Place>();
  const [next,setNext]=useState("");
  const [revision,refresh]=useState(0);
  const [pending,setPending]=useState(false);
  const lookup=useRef<AbortController|null>(null);
  const panel=useRef<HTMLDivElement>(null);
  const current=trip?.routes[selected];
  const livePoint=useRef<Place|undefined>(undefined);
  const lastUpdate=useRef(0);
  const active=useRef(current);
  active.current=current;
  const pinned=useRef(false);
  const requestedGps=useRef(false);
  const fields={from,to};

  function reset(){
    requestedGps.current=false;lookup.current?.abort();setChoices(undefined);setTrip(undefined);setStatus("");setSelected(0);
    setTracking(false);setLive(undefined);livePoint.current=undefined;setNext("");pinned.current=false;setPending(false);
  }
  async function search(side:Side,text:string){
    if(!text.trim()){setStatus("Nhập địa chỉ hoặc tên địa điểm.");return;}
    lookup.current?.abort();
    const ctl=new AbortController();lookup.current=ctl;
    setChoices(undefined);setStatus("Đang tìm địa điểm…");
    try{
      const normalize=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replaceAll("đ","d").trim();
      const term=normalize(text).replace(/^dh /,"dai hoc ").replace(/^dtu$/,"dai hoc duy tan");
      const localCity=/ha noi/.test(term)?"hanoi":/ho chi minh|sai gon|tphcm/.test(term)?"hcm":/da nang|duy tan|cau rong/.test(term)?"danang":city;
      const token=term.replace(/,? (da nang|ha noi|ho chi minh|tphcm)$/,"");
      const local:Place[]=[];
      if(/^cau rong$/.test(token))local.push(
        {name:"Cầu Rồng · đầu Tây",address:"Đường 2 Tháng 9, Đà Nẵng",lat:16.060988,lon:108.225745},
        {name:"Cầu Rồng · đầu Đông",address:"Đường Võ Văn Kiệt, Đà Nẵng",lat:16.061069,lon:108.22913});
      if(token.length>=3){
        const dataset=await fetch("/data/cities/"+localCity+".geojson",{signal:ctl.signal}).then(r=>r.json()).catch(()=>null);
        for(const item of dataset?.features||[]){
          if(local.length>=5)break;
          if(item.properties.kind!=="university"||!normalize(item.properties.name).includes(token))continue;
          const [lon,lat]=item.geometry.coordinates;
          local.push({name:item.properties.name,address:cities[localCity].label+" · "+lat.toFixed(5)+", "+lon.toFixed(5),lat,lon});
        }
      }
      const results=await api({query:text,city:localCity},ctl.signal).catch(e=>{if(!local.length)throw e;return {places:[]};});
      const places=[...local,...results.places].filter((p,i,all)=>all.findIndex(v=>Math.hypot(v.lat-p.lat,v.lon-p.lon)<0.00025)===i);
      if(ctl.signal.aborted)return;
      setChoices({side,places});setStatus(places.length?"Chọn đúng địa chỉ "+(side==="from"?"xuất phát":"đến"):"Chưa tìm thấy. Thử thêm tên thành phố.");
    }catch(e){if(!ctl.signal.aborted)setStatus((e as Error).message);}
  }
  useEffect(()=>{
    function start(){
      const params=new URLSearchParams(location.hash.slice(1));
      if(!params.has("nav"))return;
      const dest=params.get("nav")||"";
      reset();setFrom(undefined);setTo(undefined);setOpen(true);setSmall(false);
      setMode(params.get("mode")==="motorcycle"?"motorcycle":"car");
      setQuery({from:params.get("from")||"",to:dest});
      if(dest)void search("to",dest);
    }
    function gpsFailed(){
      if(requestedGps.current){requestedGps.current=false;setStatus("Không lấy được GPS. Bạn có thể nhập địa chỉ xuất phát.");}
    }
    window.addEventListener("green-gps-failed",gpsFailed);
    start();window.addEventListener("hashchange",start);
    return ()=>{lookup.current?.abort();window.removeEventListener("hashchange",start);window.removeEventListener("green-gps-failed",gpsFailed);};
  },[map]);

  function choose(side:Side,p:Place){
    reset();setQuery(q=>({...q,[side]:p.name}));
    if(side==="from"){setFrom(p);return;}
    setTo(p);
    const local=(Object.keys(cities) as CityId[]).find(id=>Math.hypot(cities[id].center[0]-p.lon,cities[id].center[1]-p.lat)<0.45);
    if(local && local!==city)changeCity(local);
    if(!from && query.from)void search("from",query.from);
    else if(!from)setStatus("Chọn vị trí GPS hoặc nhập điểm xuất phát.");
  }

  useEffect(()=>{
    if(!gps || !requestedGps.current || !open)return;
    requestedGps.current=false;
    if(gps.mocked){setStatus("GPS mô phỏng. Hãy nhập địa chỉ xuất phát.");return;}
    choose("from",gpsPlace(gps));
  },[gps]);

  useEffect(()=>{
    if(!open||!from||!to)return;
    const ctl=new AbortController();
    let loading=false;
    let started=false;
    async function load(){
      if(loading || document.hidden || !from || !to)return;
      started=true;loading=true;lastUpdate.current=Date.now();
      const origin=livePoint.current||from;
      setPending(true);
      try{
        const data:Trip=await api({from:{lat:origin.lat,lon:origin.lon},to:{lat:to.lat,lon:to.lon},mode},ctl.signal);
        if(ctl.signal.aborted)return;
        const previous=active.current;
        let index=0;
        if(previous && pinned.current){
          const scores=data.routes.map(r=>{
            const stride=Math.max(1,Math.floor(r.points.length/12));
            const samples=r.points.filter((_,i)=>i%stride===0);
            return samples.filter(([lon,lat])=>nearest({lon,lat,name:"",address:""},previous.points).distance<50).length/samples.length;
          });
          const match=Math.max(...scores);
          if(match>=0.7)index=scores.indexOf(match);else pinned.current=false;
        }
        setSelected(index);setTrip(data);setNext("");
        setStatus(index && data.routes[index].seconds-data.routes[0].seconds>=60?
          "Có tuyến nhanh hơn "+mins(data.routes[index].seconds-data.routes[0].seconds)+". Mở danh sách để đổi tuyến.":"");
      }catch(e){if(!ctl.signal.aborted)setStatus((e as Error).message+" Nếu còn tuyến trên bản đồ, đó là kết quả lần trước.");}
      finally{loading=false;if(!ctl.signal.aborted)setPending(false);}
    }
    const check=()=>{if(!started||Date.now()-lastUpdate.current>=180000)void load();};
    void load();
    const timer=setInterval(check,3000);
    document.addEventListener("visibilitychange",check);
    return ()=>{ctl.abort();clearInterval(timer);document.removeEventListener("visibilitychange",check);};
  },[from,to,mode,revision,open]);

  useEffect(()=>{
    if(!trip || !current || !open)return;
    const source="bot-routes";
    map.addSource(source,{type:"geojson",data:{type:"FeatureCollection",features:trip.routes.map((r,i)=>({
      type:"Feature" as const,geometry:{type:"LineString" as const,coordinates:r.points},properties:{i}
    }))},attribution:"© TomTom Routing"});
    for(const [id,color,width] of [["other","#64748b",5],["halo","#fff",10],["route","#155eef",6]] as const){
      map.addLayer({id:"bot-"+id,source,type:"line",filter:id==="other"?["!=",["get","i"],selected]:["==",["get","i"],selected],
        paint:{"line-color":color,"line-width":width,"line-opacity":id==="other"?0.8:0.92},layout:{"line-join":"round","line-cap":"round"}},"city-flood-zone-fill");
    }
    const pins=[current.points[0],current.points[current.points.length-1]].map((pos,i)=>new maplibregl.Marker({color:i?"#be123c":"#047857",scale:0.8}).setLngLat(pos).addTo(map));
    if(!tracking){
      const bounds=new maplibregl.LngLatBounds();
      current.points.forEach(p=>bounds.extend(p));
      const h=map.getContainer().clientHeight;
      map.stop();map.fitBounds(bounds,{padding:{top:Math.min(100,h*0.2),bottom:Math.min(h*0.52,(panel.current?.offsetHeight||100)+85),left:42,right:50},maxZoom:17,duration:500});
    }
    return ()=>{pins.forEach(p=>p.remove());if(!map.getStyle()?.sources?.[source])return;
      for(const id of ["route","halo","other"])map.removeLayer("bot-"+id);
      map.removeSource(source);};
  },[trip,current,map,selected,open,tracking]);

  useEffect(()=>{
    if(!tracking)return;
    const id="navigation:"+Date.now();
    const bridge=(window as Window & {ReactNativeWebView?:{postMessage:(s:string)=>void}}).ReactNativeWebView;
    let watch:number|undefined,off=0,first=true,last=Date.now();
    const marker=new maplibregl.Marker({color:"#0284c7",scale:0.75});
    function fail(){setTracking(false);setSmall(false);setStatus("Không theo dõi được GPS. Bật quyền vị trí chính xác và thử lại.");}
    function update(f:Fix){
      if(!active.current||document.hidden||f.mocked||![f.latitude,f.longitude,f.accuracy,f.timestamp].every(Number.isFinite)||f.accuracy<=0||f.accuracy>50||Math.abs(Date.now()-f.timestamp)>15000)return;
      last=Date.now();
      const p=gpsPlace(f),r=active.current;
      const {distance,index}=nearest(p,r.points);
      livePoint.current=p;setLive(p);
      marker.setLngLat([p.lon,p.lat]).addTo(map);
      if(first||!map.getBounds().contains([p.lon,p.lat]))map.easeTo({center:[p.lon,p.lat],zoom:16});
      const end=r.points[r.points.length-1];
      if(new maplibregl.LngLat(p.lon,p.lat).distanceTo(maplibregl.LngLat.convert(end))<30){
        setTracking(false);setSmall(false);setStatus("Bạn đã đến gần điểm đích.");return;
      }
      off=distance>Math.max(55,2*f.accuracy)?off+1:0;
      if((first&&(distance>100||index>2))||(off>=2&&Date.now()-lastUpdate.current>20000)){
        off=0;pinned.current=false;setNext("Đang tính lại từ GPS…");refresh(v=>v+1);
      }else{
        const step=r.steps.find(s=>s.index>index+0.01);
        const target=step && r.points[step.index];
        if(step && target){
          const i=Math.floor(index),segment=(j:number)=>maplibregl.LngLat.convert(r.points[j]).distanceTo(maplibregl.LngLat.convert(r.points[j+1]));
          let remaining=segment(i)*(1-index+i);
          for(let j=i+1;j<step.index;j++)remaining+=segment(j);
          setNext("Sau "+km(remaining)+" · "+step.text);
        }else setNext("Đi theo tuyến màu xanh");
      }
      first=false;
    }
    function receive(event:Event){
      let data;
      try{data=JSON.parse((event as MessageEvent).data);}catch{return;}
      if(data?.id!==id)return;
      if(data.error)fail();else if(data.fix)update(data.fix);
    }
    if(bridge){
      document.addEventListener("message",receive);window.addEventListener("message",receive);
      bridge.postMessage(id);
    }else if(navigator.geolocation){
      watch=navigator.geolocation.watchPosition(({coords,timestamp})=>update({latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy,timestamp}),fail,{enableHighAccuracy:true,maximumAge:0,timeout:30000});
    }else fail();
    const timeout=setInterval(()=>{if(!document.hidden&&Date.now()-last>45000)fail();},5000);
    function pause(){if(document.hidden){setTracking(false);setSmall(false);setStatus("Đã tạm dừng GPS khi rời bản đồ.");}}
    document.addEventListener("visibilitychange",pause);
    return ()=>{
      marker.remove();clearInterval(timeout);document.removeEventListener("visibilitychange",pause);
      if(watch!==undefined)navigator.geolocation.clearWatch(watch);
      bridge?.postMessage("navigation:stop");document.removeEventListener("message",receive);window.removeEventListener("message",receive);
    };
  },[map,tracking]);

  if(!open)return null;
  const box="rounded-lg border border-slate-300 px-2 py-1.5";
  const action="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white";
  return <section ref={panel} hidden={hidden} aria-label="Chỉ đường GreenBot" className="absolute bottom-20 left-2 z-20 max-h-[48%] w-[min(24rem,calc(100%-1rem))] overflow-auto rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-900 shadow-xl">
    <div className="flex items-center gap-3">
      <strong className="mr-auto text-emerald-800">{current?mins(current.seconds)+" · "+km(current.meters):"GreenBot · Chỉ đường"}</strong>
      <button onClick={()=>setSmall(!small)}>{small?"Mở rộng":"Thu gọn"}</button>
      <button onClick={()=>{reset();setOpen(false);history.replaceState(history.state,"",location.pathname+location.search);}}>Đóng</button>
    </div>
    {tracking && <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-blue-50 p-2 font-semibold text-blue-900">
      <span>{next||"Đang lấy GPS…"}</span>
      <button className="shrink-0 underline" onClick={()=>{setTracking(false);setSmall(false);setNext("");}}>Dừng GPS</button>
    </div>}
    {(status||pending) && <p role="status" className="mt-2 text-xs text-amber-900">{pending?"Đang tính theo giao thông hiện tại…":status}</p>}
    {!small && <div className="mt-2 space-y-2">
      {!current && <>
        {(["from","to"] as const).map(side=><form key={side} className="flex gap-1" onSubmit={e=>{e.preventDefault();void search(side,query[side]);}}>
          <input className={box+" min-w-0 flex-1"} aria-label={side==="from"?"Điểm đi":"Điểm đến"} placeholder={side==="from"?"Điểm đi":"Điểm đến"} value={query[side]} onChange={e=>{
            reset();(side==="from"?setFrom:setTo)(undefined);setQuery({...query,[side]:e.target.value});
          }}/>
          {side==="from" && <button type="button" className={box} onClick={()=>{
            requestedGps.current=true;setStatus("Đang lấy GPS…");
            document.querySelector<HTMLButtonElement>('button[aria-label="Vị trí của tôi"]')?.click();
          }}>GPS</button>}
          <button className={action}>Tìm</button>
        </form>)}
        {choices?.places.map((p,i)=><button key={i} className="block w-full border-t py-2 text-left" onClick={()=>choose(choices.side,p)}>
          <strong>{p.name}</strong><br/><span className="text-xs">{p.address}</span></button>)}
        {fields.from && fields.to && !pending && <button className={action} onClick={()=>refresh(v=>v+1)}>Thử lại</button>}
      </>}
      {current && <div className="flex items-center justify-between gap-2"><p className="text-xs">{live?.name||from?.name} → {to?.name}</p>
        <button className="shrink-0 underline" onClick={()=>{reset();setFrom(undefined);setTo(undefined);setQuery({from:"",to:""});}}>Đổi điểm</button></div>}
      <div className="flex flex-wrap gap-1">
        {["car","motorcycle"].map(v=><button key={v} aria-pressed={mode===v} className={box+" aria-pressed:bg-emerald-100"} onClick={()=>{if(v!==mode){if(live)setFrom(live);reset();setMode(v);}}}>{v==="car"?"Ô tô":"Xe máy"}</button>)}
        {current && !tracking && <button className={action} onClick={()=>{setStatus("");setNext("");setTracking(true);setSmall(true);}}>Bắt đầu GPS</button>}
      </div>
      {trip && current && <>
        <p className="text-xs">TomTom · {new Date(trip.checked).toLocaleTimeString("vi-VN")} · kiểm tra mỗi 3 phút</p>
        {trip.routes.length===1 && <p className="text-xs">Chưa có tuyến khác phù hợp.</p>}
        {trip.routes.map((r,i)=><button key={i} className={box+" block w-full text-left aria-pressed:border-blue-700 aria-pressed:bg-blue-50"} aria-pressed={i===selected} onClick={()=>{pinned.current=i!==0;setSelected(i);setStatus("");setNext("");}}>
          <strong>{i===0?"Nhanh nhất":"Tuyến "+(i+1)}{r.meters===Math.min(...trip.routes.map(x=>x.meters)) && (trip.hasShortest?" · Ngắn nhất":" · Ngắn nhất trong danh sách")}</strong>
          <div>{mins(r.seconds)} · {km(r.meters)} · {r.delay?"Chậm "+mins(r.delay):"Chưa ghi nhận trễ"}</div>
          {i>0 && <div className="text-xs font-semibold text-slate-600">{r.meters<trip.routes[0].meters?"Giảm "+km(trip.routes[0].meters-r.meters)+" · ":""}+{Math.round((r.seconds-trip.routes[0].seconds)/60)} phút so với tuyến nhanh nhất</div>}
          <div className="text-xs">{r.steps.find(s=>s.index>0)?.text}</div>
        </button>)}
        <button className="underline text-xs" onClick={()=>refresh(v=>v+1)}>Tính lại theo giao thông hiện tại</button>
        <details><summary className="cursor-pointer font-semibold">Các bước di chuyển</summary>
          <ol className="list-decimal space-y-1 pl-5">{current.steps.map((s,i)=><li key={i}>{s.text}</li>)}</ol>
        </details>
      </>}
      <p className="text-xs text-slate-600">TomTom nhận địa chỉ và tọa độ để tìm đường. GPS chỉ theo dõi khi bạn bắt đầu và mở bản đồ. Tuân thủ biển báo thực tế.</p>
    </div>}
  </section>;
}
