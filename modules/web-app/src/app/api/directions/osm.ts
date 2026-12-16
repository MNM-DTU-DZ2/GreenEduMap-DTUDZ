type Point = { lat: number; lon: number };
let nextLookup = 0;
const cache = new Map<string, {expires:number; places:Point[]}>();

export async function searchOSM(q:string) {
  const hit = cache.get(q);
  if(hit && hit.expires > Date.now()) return hit.places;
  const wait = Math.max(0, nextLookup-Date.now());
  if(wait>4500) throw new Error("429");
  nextLookup = Date.now()+wait+1100;
  await new Promise(resolve=>setTimeout(resolve,wait));
  const params = new URLSearchParams({q, countrycodes:"vn",format:"json",limit:"6",viewbox:"107.9,16.3,108.4,15.8"});
  const response = await fetch("https://nominatim.openstreetmap.org/search?"+params,{
    headers:{"User-Agent":"GreenEduMap/1.0"},signal:AbortSignal.timeout(8500)
  });
  if(!response.ok) throw new Error(String(response.status));
  const rows:{lat:string;lon:string;display_name:string}[] = await response.json();
  const places = rows.map(r=>({lat:Number(r.lat),lon:Number(r.lon),name:r.display_name,address:r.display_name}));
  if(cache.size>=300) cache.clear();
  cache.set(q,{places,expires:Date.now()+3600000});
  return places;
}

export async function driveOSM(a:Point,b:Point) {
  const response = await fetch("https://router.project-osrm.org/route/v1/driving/"+a.lon+","+a.lat+";"+b.lon+","+b.lat+"?overview=full&geometries=geojson",{signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw new Error(String(response.status));
  const {routes} = await response.json();
  return routes.map((r:{geometry:{coordinates:number[][]};distance:number;duration:number})=>({
    points:r.geometry.coordinates,meters:r.distance,seconds:r.duration,steps:[]
  }));
}
