"use client";

import { useEffect, useState } from "react";
import type { Map as CityMap, GeoJSONSource } from "maplibre-gl";
import type { Feature, LineString, Point } from "geojson";
import { cities, type CityId } from "@/lib/city-map";

import {incidentSeverities, type PublicIncident} from "@/lib/incidents";

type Jam = Feature<LineString | Point, {id:string; from?:string; to?:string; roadNumbers?:string[]; delay?:number; length?:number; magnitudeOfDelay:number}>;
const empty = {type:"FeatureCollection" as const, features:[]};
const levels = ["Chưa phân mức","Chậm nhẹ","Chậm vừa","Chậm nhiều","Chưa xác định"];

const road = (jam:Jam) => [jam.properties.roadNumbers?.join(", "),jam.properties.from,jam.properties.to].filter(Boolean).join(" → ") || "Vị trí ùn tắc";
function summary(jam: Jam) {
  const p=jam.properties;
  return [road(jam),levels[p.magnitudeOfDelay] || levels[0],typeof p.length==="number" && Math.round(p.length)+" m",
    typeof p.delay==="number" && "Chậm "+Math.ceil(p.delay/60)+" phút","TomTom"].filter(Boolean).join(" · ");
}

export default function TrafficLayer({map,city,open,onBadge,onClose,reports,hiddenReports,enableReports,failed}: {
  map:CityMap|null;city:CityId;open:boolean;onBadge:(value:string)=>void;onClose:()=>void;reports:PublicIncident[];hiddenReports:boolean;enableReports:()=>void;failed:boolean
}) {
  const [enabled,setEnabled] = useState(true);
  const [items,setItems] = useState<Jam[]>([]);
  const [status,setStatus] = useState("Đang kiểm tra nguồn…");
  const [query,setQuery] = useState("");
  const [flowTime,setFlowTime]=useState(0);
  const [flowStatus,setFlowStatus]=useState("");
  const [revision,setRevision] = useState(0);
  useEffect(()=>{
    const total=reports.length+(enabled?items.length:0);
    onBadge(total?total+" vị trí":!enabled?"Tắt tuyến":flowTime?"Xem tuyến":status.startsWith("Đang")?"Đang tải":"Thiếu nguồn");
  },[enabled,items.length,reports.length,status,flowTime,onBadge]);

  useEffect(()=>{
    if(!map || !enabled || !flowTime || !map.getLayer("traffic-casing")) return;
    const id="traffic-flow";
    setFlowStatus("Đang tải tốc độ theo tuyến…");
    let error=false;
    const failedTile=(e:{type:string} & {sourceId?:string})=>{
      if(e.sourceId===id){error=true;setFlowStatus("Không tải được một số đoạn đường. Dữ liệu có thể thiếu.");}
    };
    const loaded=()=>{
      if(error || !map.getLayer("traffic-slow")) return;
      const any=map.queryRenderedFeatures({layers:["traffic-slow"]}).length>0;
      setFlowStatus(map.getZoom()<9?"Phóng to để xem tốc độ.":any?"Chạm đoạn đường màu để xem tỷ lệ tốc độ.":"Không thấy đoạn chậm trong dữ liệu đang hiển thị. Có thể thiếu vùng phủ.");
    };
    map.on("error",failedTile);
    map.on("idle",loaded);
    map.addSource(id,{type:"vector",minzoom:9,maxzoom:15,bounds:[102,8,110,23.5],
      tiles:[location.origin+"/api/traffic?city="+city+"&tile={z}/{x}/{y}&v="+flowTime],attribution:"© TomTom Traffic"});
    map.addLayer({id:"traffic-slow",source:id,"source-layer":"Traffic flow",type:"line",
      filter:["all",["has","traffic_level"],[">=",["get","traffic_level"],0],["<",["get","traffic_level"],0.7]],
      paint:{"line-color":["step",["get","traffic_level"],"#991b1b",0.3,"#ef4444",0.5,"#f59e0b"],
        "line-width":["interpolate",["linear"],["zoom"],9,2,13,4,17,8]},
      layout:{"line-cap":"round","line-join":"round"}},"traffic-casing");
    return ()=>{
      map.off("error",failedTile);
      map.off("idle",loaded);
      if(!map.getStyle()?.sources?.[id]) return;
      map.removeLayer("traffic-slow");map.removeSource(id);
    };
  },[map,city,enabled,flowTime,revision]);

  useEffect(()=>{
    if (!map || !enabled) return;
    map.addSource("traffic-live",{type:"geojson",data:empty,attribution:"© TomTom Traffic"});
    const source=map.getSource("traffic-live") as GeoJSONSource;
    const colors = ["match",["get","magnitudeOfDelay"],1,"#d49b00",2,"#ea580c",3,"#b91c1c","#6d28d9"] as import("maplibre-gl").ExpressionSpecification;
    map.addLayer({id:"traffic-casing",source:"traffic-live",type:"line",filter:["==",["geometry-type"],"LineString"],
      paint:{"line-color":"#fff","line-width":11},layout:{"line-cap":"round","line-join":"round"}},"city-flood-zone-fill");
    map.addLayer({id:"traffic-lines",source:"traffic-live",type:"line",filter:["==",["geometry-type"],"LineString"],
      paint:{"line-color":colors,"line-width":7},layout:{"line-cap":"round","line-join":"round"}},"city-flood-zone-fill");
    map.addLayer({id:"traffic-points",source:"traffic-live",type:"circle",filter:["==",["geometry-type"],"Point"],
      paint:{"circle-radius":7,"circle-color":colors,"circle-stroke-width":2,"circle-stroke-color":"#fff"}},"city-flood-zone-fill");
    map.addLayer({id:"traffic-names",type:"symbol",source:"traffic-live",
      layout:{"symbol-placement":"line-center","text-field":["get","caption"],"text-font":["Noto Sans Regular"],"text-size":13,"text-offset":[0,-1],"text-rotation-alignment":"viewport"},
      paint:{"text-color":"#881337","text-halo-color":"#fff","text-halo-width":2}});
    const controller=new AbortController();
    let last=0;
    async function update() {
      if (document.hidden || Date.now()-last < 180000) return;
      last=Date.now();
      try {
        const response=await fetch("/api/traffic?city="+city,{signal:controller.signal,cache:"no-store"});

        const data=await response.json();
        if (controller.signal.aborted) return;
        setFlowTime(data.configured?Date.now():0);
        if (!response.ok) throw new Error();
        if (!data.configured) {
          setItems([]);source.setData(empty);
          setStatus("Chưa kết nối TomTom. Chưa có dữ liệu tốc độ và độ trễ theo tuyến.");
          return;
        }
        data.items.sort((a:Jam,b:Jam)=>(b.properties.delay??0)-(a.properties.delay??0));
        setItems(data.items);
        source.setData({type:"FeatureCollection",features:data.items.map((item:Jam)=>({...item,properties:{...item.properties,summary:summary(item),caption:road(item)+(item.properties.delay?" +"+Math.ceil(item.properties.delay/60)+" phút":"")}}))});
        setStatus(data.items.length+" điểm hoặc đoạn ùn tắc · "+new Date(data.checked).toLocaleTimeString("vi-VN"));
      } catch {
        if (controller.signal.aborted) return;
        if(!navigator.onLine) setFlowTime(0);
        setStatus("Không tải được dữ liệu ùn tắc TomTom.");
        setItems([]);
        source.setData(empty);
      }
    }
    setItems([]);setFlowTime(0);setQuery("");
    setStatus("Đang kiểm tra nguồn…");
    void update();
    const timer=setInterval(update,1000);
    document.addEventListener("visibilitychange",update);
    return ()=>{
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange",update);
      if (!map.getStyle()?.sources?.["traffic-live"]) return;
      map.removeLayer("traffic-names");map.removeLayer("traffic-casing");
      map.removeLayer("traffic-lines");
      map.removeLayer("traffic-points");
      map.removeSource("traffic-live");
    };
  },[city,map,enabled,revision]);
  if (!open) return null;
  return <section aria-label="Giao thông trên bản đồ" className="absolute bottom-[5.5rem] right-2 z-30 max-h-[55%] w-[min(21rem,calc(100%-1rem))] space-y-3 overflow-auto rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900 shadow-xl">
    <div className="flex items-center justify-between"><strong>Ùn tắc · {cities[city].label}</strong>
      <button type="button" onClick={onClose} className="rounded border px-2 py-1">Đóng</button></div>
    {enabled && <div className="space-y-1 rounded-lg bg-slate-100 p-3 text-xs">
      <p role="status" className="font-semibold">{status}</p>
      {!!flowTime && <>
        <p>Tốc độ so với khi đường thông thoáng · ngưỡng hiển thị của dự án</p>
        <p className="flex flex-wrap gap-2 font-semibold"><span className="text-red-900">● Dưới 30%</span><span className="text-red-600">● 30–49%</span><span className="text-amber-700">● 50–69%</span></p>
        <p>{flowStatus}</p><p>Đường chậm có thể do nhiều nguyên nhân. Viền trắng đánh dấu sự cố ùn tắc do TomTom cung cấp.</p>
      </>}
    </div>}
    <p className="font-semibold">Cộng đồng · 60 phút gần nhất</p>
    {hiddenReports ? <button className="underline" onClick={enableReports}>Hiện lại báo cáo trên bản đồ</button> : failed ? <p>Không tải được báo cáo.</p> :
      reports.length ? reports.map(item=><button key={item.id} className="block w-full rounded-lg bg-amber-50 p-2 text-left" onClick={()=>{
        map?.flyTo({center:[item.longitude,item.latitude],zoom:16});onClose();
      }}>{item.title} · {item.severity?incidentSeverities[item.severity].label:"Chưa phân mức"} · {new Date(item.created_at).toLocaleTimeString("vi-VN")}</button>) :
      <p className="text-xs">Chưa có báo cáo đã duyệt trong vùng đang xem. Đường vẫn có thể ùn tắc.</p>}
    <label className="flex items-center gap-2 border-t pt-3 font-semibold"><input type="checkbox" checked={enabled} onChange={event=>setEnabled(event.target.checked)}/> Đoạn đường ùn tắc</label>
    {enabled && <>
      <p className="text-xs">TomTom · khu vực trung tâm · kiểm tra mỗi 3 phút</p>

      <button type="button" className="text-xs underline" onClick={()=>setRevision(value=>value+1)}>Kiểm tra lại</button>
      {items.length>0 && <>
        <p className="text-xs">🟡 Chậm nhẹ · 🟠 Chậm vừa · 🔴 Chậm nhiều · 🟣 Chưa phân mức</p>
        <input type="search" placeholder="Tìm tên đường ùn tắc" value={query} onChange={event=>setQuery(event.target.value)} className="w-full rounded border bg-transparent p-2"/>
        <div className="max-h-60 overflow-auto">{items.filter(item=>road(item).toLowerCase().includes(query.toLowerCase())).map(item=>{
          const info=item.properties;
          const coordinates=item.geometry.coordinates;
          const point=item.geometry.type==="Point"?item.geometry.coordinates:item.geometry.coordinates[Math.floor(coordinates.length/2)];
          return <button key={info.id} type="button" className="block w-full border-t py-2 text-left text-xs" onClick={()=>{if(item.geometry.type==="LineString" && item.geometry.coordinates.length){
              const xs=item.geometry.coordinates.map(p=>p[0]),ys=item.geometry.coordinates.map(p=>p[1]);
              map?.fitBounds([[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]],{padding:55,maxZoom:17});
            }else map?.flyTo({center:[point[0],point[1]],zoom:16});
            onClose();}}>
            <strong>{road(item)}</strong><br/>{levels[info.magnitudeOfDelay] ?? levels[0]}
            {typeof info.length==="number" && " · "+Math.round(info.length)+" m"}
            {typeof info.delay==="number" && " · chậm "+Math.ceil(info.delay/60)+" phút"}
          </button>;
        })}</div>
      </>}
    </>}
  </section>;
}
