import {useEffect, useMemo, useState} from "react";
import maplibre from "maplibre-gl";
import CityDataMap from "@/components/map/CityDataMap";
import {useCityData} from "@/hooks/useCityData";
import {modelTime, nearestCell, readingAt} from "@/lib/city-summary";
import type {Metric, ModelPoint} from "@/lib/city-map";
import type {Report} from "./report";

function describe(data:Report, points:ModelPoint[], loading:boolean) {
  const now=Date.now()/1000;
  const rain:number[]=[], air:number[]=[];
  const pins=data.pins.map(pin=>{
    if(!pin.sample || (!data.query.weather && !data.query.air))return pin;
    const parts=[pin.label];
    function read(metric:Metric){
      const cell=nearestCell(points,metric,...pin.point);
      return cell && readingAt(cell,metric,now);
    }
    if(data.query.weather){
      const temp=read("temperature_2m"), humidity=read("relative_humidity_2m"), amount=read("precipitation");
      if(temp)parts.push(temp.value+" °C");
      if(humidity)parts.push("ẩm "+humidity.value+"%");
      if(amount){
        rain.push(amount.value);
        parts.push(amount.value+" mm/15 phút",modelTime.format(amount.time*1000));
      } else if(!loading)parts.push("Thiếu số liệu mưa");
    }
    if(data.query.air){
      const index=read("us_aqi"), dust=read("pm2_5");
      if(index){
        const a=index.value;
        air.push(a);
        parts.push("AQI Mỹ "+a+" ("+(a<=50?"tốt":a<=100?"trung bình":a<=150?"kém cho nhóm nhạy cảm":a<=200?"xấu":a<=300?"rất xấu":"nguy hại")+")",modelTime.format(index.time*1000));
      } else if(!loading)parts.push("Thiếu AQI");
      if(dust)parts.push("PM₂.₅ "+dust.value+" µg/m³");
    }
    return {...pin,label:parts.filter(Boolean).join(" · ")};
  });
  const summary=[];
  if(rain.length)summary.push(rain.some(n=>n>0)
    ? "Có mưa tại "+rain.filter(n=>n>0).length+"/"+rain.length+" điểm có dữ liệu, cao nhất "+Math.max(...rain)+" mm/15 phút."
    : "Chưa ghi nhận mưa tại "+rain.length+" điểm có dữ liệu.");
  if(air.length)summary.push("AQI Mỹ "+(Math.min(...air)===Math.max(...air)?air[0]:Math.min(...air)+"–"+Math.max(...air))+" tại "+air.length+" điểm có dữ liệu.");
  return {pins,summary};
}

export default function ReportMap({data}:{data:Report}) {
  const [map,setMap]=useState<maplibre.Map|null>(null);
  const {query,city}=data;
  const model=useCityData(city);
  const {pins,summary}=useMemo(()=>describe(data,model.points,model.loading),[data,model.points,model.loading]);
  const [metric,setMetric]=useState<Metric>(query.air?"us_aqi":"precipitation");
  const metrics:Partial<Record<Metric,string>>={
    ...(query.weather?{precipitation:"Mưa",temperature_2m:"Nhiệt độ"}:{}),
    ...(query.air?{us_aqi:"AQI",pm2_5:"Bụi mịn"}:{})
  };

  useEffect(()=>{
    if(!map)return;
    map.scrollZoom.disable();
    const bounds=new maplibre.LngLatBounds();
    data.path.forEach(p=>bounds.extend(p));
    data.pins.forEach(p=>bounds.extend(p.point));
    map.fitBounds(bounds,{padding:46,maxZoom:14,duration:0});
    if(data.path.length>1&&!map.getLayer("trip")){
      map.addLayer({id:"trip",type:"line",source:{type:"geojson",data:{type:"LineString",coordinates:data.path}},paint:{"line-color":"#075985","line-width":5,"line-opacity":0.8}},"city-flood-zone-fill");
    }
  },[map,data]);

  useEffect(()=>{
    if(!map)return;
    const markers=pins.map(({point,label,warning},i)=>{
      const el=document.createElement("button");
      el.className="h-7 w-7 rounded-full border-2 border-white text-sm font-bold text-white shadow-lg";
      el.style.background=warning?"#be123c":"#047857";
      el.textContent=String(i+1);
      el.title=label;
      return new maplibre.Marker({element:el}).setLngLat(point).setPopup(new maplibre.Popup({offset:16}).setText(label)).addTo(map);
    });
    return ()=>markers.forEach(marker=>marker.remove());
  },[map,pins]);

  return <div className="mt-3 space-y-2 text-sm">
    {summary.map(line=><p className="font-semibold" key={line}>{line}</p>)}
    <div className="flex flex-wrap gap-2">
      {Object.entries(metrics).map(([key,label])=><button key={key} aria-pressed={metric===key} className="rounded-full border px-3 py-1 aria-pressed:bg-emerald-800 aria-pressed:text-white" onClick={()=>setMetric(key as Metric)}>{label}</button>)}
    </div>
    <div className="relative h-72 overflow-hidden rounded-xl bg-slate-100 text-slate-900">
      <CityDataMap embedded={{city,metric,data:model,onMapReady:setMap,traffic:query.traffic,hideModel:!query.weather&&!query.air}}/>
    </div>
    {query.traffic&&<p className="text-xs">Đường chậm từ cam đến đỏ · Tuyến đã chọn màu xanh lam</p>}
    {(query.weather||query.air)&&<p className="text-xs">{model.loading?"Đang tải dữ liệu…":"Ước tính từ Open-Meteo / CAMS · Giờ Việt Nam"}</p>}
    <div className="max-h-48 overflow-auto">
      {pins.map(({point,label,warning},i)=><button key={i} className="flex w-full items-start gap-2 rounded-lg p-2 text-left hover:bg-emerald-500/10" onClick={()=>map?.easeTo({center:point,zoom:15})}>
        <span className={`w-6 shrink-0 rounded-full text-center font-bold text-white ${warning?"bg-rose-700":"bg-emerald-700"}`}>{i+1}</span>{label}
      </button>)}
    </div>
  </div>;
}
