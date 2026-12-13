import { cities, isCity, type CityId } from "@/lib/city-map";
import type { Feature, LineString, Point } from "geojson";

type Jam = Feature<LineString | Point, {
  id: string; iconCategory: number; magnitudeOfDelay: number; from?: string; to?: string;
  length?: number; delay?: number; startTime?: string; roadNumbers?: string[];
}>;
const cache = new Map<CityId, { expires: number; request: Promise<{items: Jam[]; checked: string}> }>();

async function getJams(city: CityId, key: string) {
  const [lon, lat] = cities[city].center;
  const params = new URLSearchParams({
    bbox: [lon-0.16,lat-0.16,lon+0.16,lat+0.16].join(","),
    fields: "{incidents{type,geometry{type,coordinates},properties{id,iconCategory,magnitudeOfDelay,from,to,length,delay,startTime,roadNumbers}}}",
    categoryFilter: "6", timeValidityFilter: "present", language: "en-GB", key,
  });
  const response = await fetch("https://api.tomtom.com/traffic/services/5/incidentDetails?" + params,
    { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(String(response.status));
  const {incidents} = await response.json() as {incidents: Jam[]};
  if (!Array.isArray(incidents)) throw new Error();
  const items = incidents.filter(item => item.properties?.iconCategory === 6 &&
    ["LineString","Point"].includes(item.geometry?.type) && Array.isArray(item.geometry?.coordinates));
  return {items, checked: new Date().toISOString()};
}

// Bound requests to Vietnam and limit upstream calls per server process.
let budgetStart = 0;
let tileRequests = 0;
const tiles = new Map<string,Promise<ArrayBuffer>>();
async function flow(tile:string,key:string) {
  if(!/^\d{1,2}\/\d{1,5}\/\d{1,5}$/.test(tile)) return new Response(null,{status:400});
  const [z,x,y]=tile.split("/").map(Number);
  const lon=(i:number)=>360*i/2**z-180;
  const lat=(i:number)=>Math.atan(Math.sinh(Math.PI*(1-2*i/2**z)))*180/Math.PI;
  if(z<9 || z>15 || lon(x)>110 || lon(x+1)<102 || lat(y)<8 || lat(y+1)>23.5)
    return new Response(null,{status:204});
  if(Date.now()-budgetStart>=180000){tiles.clear();budgetStart=Date.now();tileRequests=0;}
  const id=[z,x,y].join("/");
  let pending=tiles.get(id);
  if(!pending){
    if(++tileRequests>120) return new Response(null,{status:429});
    pending=fetch("https://api.tomtom.com/traffic/map/4/tile/flow/relative/"+id+".pbf?key="+encodeURIComponent(key),{
      cache:"no-store",signal:AbortSignal.timeout(9000)
    }).then(async response=>{
      if(!response.ok) throw new Error(String(response.status));
      return response.arrayBuffer();
    });
    tiles.set(id,pending);
  }
  try {
    const bytes=await pending;
    return new Response(bytes.byteLength?bytes:null,{status:bytes.byteLength?200:204,headers:{
      "Content-Type":"application/vnd.mapbox-vector-tile","Cache-Control":"no-store"
    }});
  } catch(error){
    tiles.delete(id);
    return new Response(null,{status:error instanceof Error && error.message==="429"?429:503});
  }
}

export async function GET(request: Request) {
  const city = new URL(request.url).searchParams.get("city");
  const headers = {"Cache-Control":"no-store"};
  if (!isCity(city)) return Response.json({}, {status:400,headers});
  const key = process.env.TOMTOM_API_KEY?.trim();
  if (!key && new URL(request.url).searchParams.has("tile")) return new Response(null,{status:503});
  if (!key) return Response.json({configured:false}, {headers});
  const tile=new URL(request.url).searchParams.get("tile");
  if(tile!==null) return flow(tile,key);
  let entry = cache.get(city);
  if (!entry || Date.now() >= entry.expires) {
    entry = {expires: Date.now()+180000, request:getJams(city,key)};
    cache.set(city,entry);
  }
  try {
    return Response.json({configured:true,...await entry.request}, {headers});
  } catch (error) {
    const status = error instanceof Error && error.message === "429" ? 429 : 503;
    return Response.json({configured:true,error:"Nguồn ùn tắc tạm gián đoạn."}, {status,headers});
  }
}
