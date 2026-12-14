"use client";

import {useEffect,useRef,useState} from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {cities,type CityId} from "@/lib/city-map";
import {vietnamBasemapUrl} from "@/lib/map-config";

type Pin={latitude:number;longitude:number};
function send(data:object){
  (window as Window & {ReactNativeWebView?:{postMessage:(s:string)=>void}}).ReactNativeWebView?.postMessage(JSON.stringify(data));
}

export default function IncidentPin(){
  const div=useRef<HTMLDivElement>(null);
  const map=useRef<maplibregl.Map|null>(null);
  const marker=useRef<maplibregl.Marker|null>(null);
  const [point,setPoint]=useState<Pin|null>(null);
  const [hint,setHint]=useState("Đang mở bản đồ…");
  const [native,setNative]=useState(false);
  useEffect(()=>{
    const view=new maplibregl.Map({container:div.current!,style:vietnamBasemapUrl,center:cities.danang.center,zoom:13,attributionControl:{compact:true}});
    map.current=view;
    view.addControl(new maplibregl.NavigationControl({showCompass:false}));
    const pin=new maplibregl.Marker({color:"#be123c",draggable:true});
    marker.current=pin;
    const inApp=Boolean((window as Window & {ReactNativeWebView?:unknown}).ReactNativeWebView);
    setNative(inApp);
    let touched=false;
    const markTouched=()=>{touched=true;};
    div.current!.addEventListener("pointerdown",markTouched);
    const place=(p:maplibregl.LngLat)=>{
      const {lat,lng}=p.wrap();
      pin.setLngLat([lng,lat]).addTo(view);
      setPoint({latitude:lat,longitude:lng});
      setHint("Kéo ghim hoặc chạm lại để chỉnh điểm sự cố.");
      send({type:"selection",latitude:lat,longitude:lng});
    };
    pin.on("dragstart",()=>{touched=true;setPoint(null);send({type:"clear"});});
    pin.on("dragend",()=>place(pin.getLngLat()));
    view.on("click",e=>{
      touched=true;
      place(e.lngLat);
      if(view.getZoom()<16)view.easeTo({center:e.lngLat,zoom:17});
    });
    function init(event:Event){
      let p;
      try{p=JSON.parse((event as MessageEvent).data);}catch{return;}
      if(touched || p?.type!=="initial" || !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) || Math.abs(p.latitude)>85 || Math.abs(p.longitude)>180)return;
      view.jumpTo({center:[p.longitude,p.latitude],zoom:18});
      place(new maplibregl.LngLat(p.longitude,p.latitude));
    }
    window.addEventListener("message",init);document.addEventListener("message",init);
    view.once("load",()=>{if(!touched)setHint("Chạm đúng vị trí sự cố để đặt ghim.");send({type:"ready"});});
    view.on("error",()=>{if(!view.isStyleLoaded())setHint("Bản đồ chưa tải xong. Kiểm tra kết nối nếu thiếu đường.");});
    return ()=>{view.getContainer().removeEventListener("pointerdown",markTouched);window.removeEventListener("message",init);document.removeEventListener("message",init);pin.remove();view.remove();};
  },[]);
  return <main className="flex h-screen h-dvh flex-col bg-white text-slate-900">
    <div className="flex flex-wrap gap-2 p-2">{(Object.keys(cities) as CityId[]).map(id=>
      <button className="rounded-lg border px-3 py-2 text-sm" key={id} onClick={()=>{
        marker.current?.remove();setPoint(null);send({type:"clear"});setHint("Chạm vào bản đồ để đặt ghim.");
        map.current?.jumpTo({center:cities[id].center,zoom:13});
      }}>{cities[id].label}</button>)}</div>
    <div ref={div} className="min-h-0 flex-1"/>
    <section className="shrink-0 space-y-2 p-3 text-sm">
      <p role="status">{hint}</p>
      {point && <strong className="block">Vĩ độ {point.latitude.toFixed(6)} · Kinh độ {point.longitude.toFixed(6)}</strong>}
      {!native && <button className="w-full rounded-xl bg-emerald-800 py-3 font-semibold text-white disabled:bg-slate-400"
        disabled={!point} onClick={()=>{if(point){send({type:"confirm",...point});setHint("Đã xác nhận điểm sự cố.");}}}>Xác nhận điểm sự cố</button>}
    </section>
  </main>;
}
