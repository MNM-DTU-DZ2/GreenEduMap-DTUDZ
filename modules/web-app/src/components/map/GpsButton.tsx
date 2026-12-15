"use client";

import {useEffect,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import {LocateFixed} from "lucide-react";

export type Fix={latitude:number;longitude:number;accuracy:number;timestamp:number;mocked?:boolean};

function valid(p:Fix){
  return [p.latitude,p.longitude,p.accuracy,p.timestamp].every(Number.isFinite)
    && Math.abs(p.latitude)<=90 && Math.abs(p.longitude)<=180 && !!(p.latitude || p.longitude)
    && p.accuracy>0 && Math.abs(Date.now()-p.timestamp)<=15000;
}

export default function GpsButton({map,onFix,fix}:{map:maplibregl.Map;onFix:(p:Fix|null)=>void;fix:Fix|null}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const cancel=useRef<()=>void>(()=>{});
  useEffect(()=>()=>cancel.current(),[map]);
  useEffect(()=>{
    if(!fix) return;
    const dot=document.createElement("div");
    dot.style.cssText="width:18px;height:18px;background:#0369ff;border:3px solid white;border-radius:50%;box-shadow:0 1px 6px #1239;";
    const ring=document.createElement("div");
    ring.style.cssText="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);border:1px solid #0066dd;background:#2684ff30;border-radius:50%;pointer-events:none";
    dot.appendChild(ring);
    const marker=new maplibregl.Marker({element:dot}).setLngLat([fix.longitude,fix.latitude]).addTo(map);
    const resize=()=>{
      const metersPerPixel=40075016.7*Math.cos(fix.latitude*Math.PI/180)/(512*2**map.getZoom());
      ring.style.width=ring.style.height=Math.min(4000,2*fix.accuracy/Math.max(0.001,metersPerPixel))+"px";
    };
    resize();map.on("zoom",resize);
    return ()=>{map.off("zoom",resize);marker.remove();};
  },[map,fix]);

  function locate(){
    cancel.current();
    onFix(null);setBusy(true);setError("");
    let watch:number|undefined, best:Fix|undefined, finished=false;
    const id="gps:"+Date.now();
    const bridge=(window as Window & {ReactNativeWebView?:{postMessage:(s:string)=>void}}).ReactNativeWebView;
    const timer=setTimeout(()=>finish(),bridge?45000:25000);
    function receive(event:Event){
      if(typeof (event as MessageEvent).data!=="string") return;
      try{
        const data=JSON.parse((event as MessageEvent).data);
        if(data?.id!==id) return;
        if(data.fix && valid(data.fix)) best=data.fix;
        finish(typeof data.error==="string"?data.error:undefined);
      }catch{return;}
    }
    function cleanup(){
      finished=true;clearTimeout(timer);
      if(watch!==undefined) navigator.geolocation.clearWatch(watch);
      window.removeEventListener("message",receive);
      document.removeEventListener("message",receive);
    }
    cancel.current=cleanup;
    function finish(message?:string){
      if(finished)return;
      cleanup();setBusy(false);
      if(message || !best || !valid(best) || best.accuracy>100){
        window.dispatchEvent(new Event("green-gps-failed"));
        setError(message || (best?"Vị trí cũ hoặc sai số trên 100 m.":"Chưa có vị trí.")+" Bật GPS và thử lại ngoài trời.");
        return;
      }
      onFix(best);
    }
    if(bridge){
      window.addEventListener("message",receive);
      document.addEventListener("message",receive);
      bridge.postMessage(id);
    }else if(navigator.geolocation){
      watch=navigator.geolocation.watchPosition(({coords,timestamp})=>{
        const {latitude,longitude,accuracy}=coords;
        const p={latitude,longitude,accuracy,timestamp};
        if(!valid(p))return;
        if(!best || !valid(best) || accuracy<=best.accuracy) best=p;
        if(accuracy<=15)finish();
      },e=>finish(e.code===1?"Cho phép trang web dùng vị trí trong cài đặt trình duyệt.":undefined),
      {enableHighAccuracy:true,maximumAge:0,timeout:24000});
    }else finish("Định vị cần HTTPS hoặc localhost.");
  }
  return <div className="absolute bottom-10 left-2 z-20 max-w-[42%] text-xs text-slate-900">
    {(error || fix) && <p role="status" className="mb-1 rounded-lg bg-white p-2 shadow">{error || (fix && <>
      {fix.mocked?"Mô phỏng":"Vị trí lúc "+new Date(fix.timestamp).toLocaleTimeString("vi-VN")} · ±{Math.ceil(fix.accuracy)} m
      <button className="ml-2 underline" onClick={()=>onFix(null)}>Ẩn</button></>)}</p>}
    <button aria-label="Vị trí của tôi" disabled={busy} onClick={locate} className="flex items-center gap-1 rounded-xl bg-white p-2 font-semibold shadow">
      <LocateFixed size={20} color="#0369dd"/>{busy?"Đang đo…":"GPS"}
    </button>
  </div>;
}
