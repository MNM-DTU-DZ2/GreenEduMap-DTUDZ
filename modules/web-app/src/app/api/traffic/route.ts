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
  const routeToLat = new URL(request.url).searchParams.get("to_lat");
  const routeToLon = new URL(request.url).searchParams.get("to_lon");
  const routeFrom = new URL(request.url).searchParams.get("from");
  const key = process.env.TOMTOM_API_KEY?.trim();

  if (routeFrom && routeToLat && routeToLon) {
    try {
      if (!key) {
        const geocodeUrl = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
          q:`${routeFrom}, Vietnam`,
          format:"json",
          limit:"1",
          countrycodes:"vn",
        });
        const geocodeResponse = await fetch(geocodeUrl, {
          cache:"no-store",
          headers:{ "User-Agent":"GreenEduMap/1.0" },
          signal:AbortSignal.timeout(10000),
        });
        if (!geocodeResponse.ok) throw new Error(String(geocodeResponse.status));
        const geocodeData = await geocodeResponse.json() as Array<{lat:string;lon:string;display_name?:string}>;
        const origin = geocodeData[0];
        if (!origin) {
          return Response.json({
            configured:true,
            found:false,
            message:"Không tìm thấy điểm xuất phát.",
          }, {headers});
        }
        const routeUrl = "https://router.project-osrm.org/route/v1/driving/" +
          `${origin.lon},${origin.lat}:${routeToLon},${routeToLat}` +
          "?alternatives=false&steps=true&overview=false";
        const routeResponse = await fetch(routeUrl, {
          cache:"no-store",
          signal:AbortSignal.timeout(10000),
        });
        if (!routeResponse.ok) throw new Error(String(routeResponse.status));
        const routeData = await routeResponse.json() as {
          code?:string;
          routes?: Array<{
            distance?:number;
            duration?:number;
            legs?: Array<{steps?:Array<{name?:string;maneuver?:{type?:string;modifier?:string}}>}>;
          }>;
        };
        const route = routeData.routes?.[0];
        if (!route) throw new Error("No route");
        const instructions: string[] = [];
        for (const leg of route.legs || []) {
          for (const step of leg.steps || []) {
            if (!step.name && !step.maneuver?.type) continue;
            const action = step.maneuver?.modifier
              ? `${step.maneuver.type} ${step.maneuver.modifier}`
              : step.maneuver?.type;
            instructions.push(`${action || "Tiếp tục"}${step.name ? ` trên ${step.name}` : ""}`);
          }
        }
        return Response.json({
          configured:true,
          found:true,
          origin:{
            address:origin.display_name,
            lat:Number(origin.lat),
            lon:Number(origin.lon),
          },
          destination:{lat:Number(routeToLat),lon:Number(routeToLon)},
          summary:{
            lengthInMeters:route.distance,
            travelTimeInSeconds:route.duration,
          },
          instructions,
        }, {headers});
      }
      const searchUrl = "https://api.tomtom.com/search/2/geocode/" +
        encodeURIComponent(routeFrom) + ".json?" + new URLSearchParams({
          key,
          limit: "1",
          countrySet: "VN",
        });
      const searchResponse = await fetch(searchUrl, {
        cache:"no-store",
        signal:AbortSignal.timeout(10000),
      });
      if (!searchResponse.ok) throw new Error(String(searchResponse.status));
      const searchData = await searchResponse.json() as {
        results?: Array<{position?: {lat:number; lon:number}; address?: {freeformAddress?:string}}>
      };
      const origin = searchData.results?.[0];
      if (!origin?.position) {
        return Response.json({
          configured:true,
          found:false,
          message:"Không tìm thấy điểm xuất phát.",
        }, {headers});
      }
      const fromPosition = origin.position;
      const routeUrl = "https://api.tomtom.com/routing/1/calculateRoute/" +
        `${fromPosition.lat},${fromPosition.lon}:${routeToLat},${routeToLon}/json?` +
        new URLSearchParams({
          key,
          instructionsType:"text",
          language:"vi-VN",
          travelMode:"car",
          routeType:"fastest",
          departAt:"now",
        });
      const routeResponse = await fetch(routeUrl, {
        cache:"no-store",
        signal:AbortSignal.timeout(10000),
      });
      if (!routeResponse.ok) throw new Error(String(routeResponse.status));
      const routeData = await routeResponse.json() as {
        routes?: Array<{
          summary?: {lengthInMeters?:number; travelTimeInSeconds?:number; trafficDelayInSeconds?:number};
          guidance?: {instructions?: Array<{message?:string; routeOffsetInMeters?:number}>};
        }>
      };
      const route = routeData.routes?.[0];
      if (!route) throw new Error("No route");
      return Response.json({
        configured:true,
        found:true,
        origin:{
          address: origin.address?.freeformAddress,
          lat:fromPosition.lat,
          lon:fromPosition.lon,
        },
        destination:{lat:Number(routeToLat),lon:Number(routeToLon)},
        summary:route.summary,
        instructions:(route.guidance?.instructions || [])
          .map(item => item.message)
          .filter((item): item is string => Boolean(item)),
      }, {headers});
    } catch {
      const mapsUrl = "https://www.google.com/maps/dir/?api=1" +
        `&origin=${encodeURIComponent(routeFrom)}` +
        `&destination=${encodeURIComponent(`${routeToLat},${routeToLon}`)}`;
      return Response.json({
        configured:true,
        found:false,
        message:"Không thể lấy tuyến đường lúc này.",
        maps_url:mapsUrl,
      }, {status:503,headers});
    }
  }
  if (!isCity(city)) return Response.json({}, {status:400,headers});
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
