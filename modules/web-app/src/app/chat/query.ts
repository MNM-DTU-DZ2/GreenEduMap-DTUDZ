export type Point = [number, number];
export type Query = { places: string[]; weather: boolean; air: boolean; flood: boolean; traffic: boolean; motorcycle: boolean };

export function parseReport(text: string): Query | null {
  const raw = text.normalize("NFC").trim().replace(/\s+/g, " ").replace(/[?!.]+$/, "");
  const s = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const air = /\b(khong khi|o nhiem|aqi|bui min|pm2)/.test(s);
  const flood = /\b(ngap|lut|lu lut)\b/.test(s);
  const traffic = /\b(ket xe|un tac|tac duong|giao thong|tac xe)\b/.test(s);
  const weather = /\b(thoi tiet|mua|nhiet do|nang nong|do am)\b/.test(s);
  if (!(weather || air || flood || traffic) || /\b(ngay mai|hom qua|tuan toi|la gi|nguyen nhan|tai sao|cach giam)\b/.test(s)) return null;
  if (/\bmua\b/.test(s) && !/mưa/i.test(raw) && /\bmua (sam|xe|hang|ve|do|o dau)\b/.test(s)) return null;
  if (/^(?:chi duong|tim duong|dan duong).*\b(?:ne|tranh) (?:ket xe|un tac)$/.test(s)) return null;
  const trip = /(?:^| )tu (.+?) (?:den|toi|sang|->|→) (.+)$/.exec(s);
  function clean(part: string, offset: number) {
    const start = part.match(/^(?:(?:o|tai|khu vuc|khu|hien tai|hom nay|bay gio|cho toi biet|xem|tinh hinh|thoi tiet|nhiet do|chat luong khong khi|o nhiem khong khi|khong khi|aqi|giao thong|ngap lut|ngap|ket xe|mua) )*/)?.[0].length || 0;
    const rest = part.slice(start);
    const end = rest.search(/ (?:co|dang|bi|hom nay|bay gio|hien tai|the nao|nhu the nao|ra sao|mua|ngap|ket xe|un tac|thoi tiet|khong khi|o nhiem|aqi|giao thong|nhiet do|luc nay)\b/);
    return raw.slice(offset + start, offset + start + (end < 0 ? rest.length : end)).replace(/[, ]+$/, "");
  }
  let places: string[];
  if (trip) {
    places = [clean(trip[1], trip.index + trip[0].indexOf("tu ") + 3), clean(trip[2], s.length - trip[2].length)];
  } else {
    const prefix = s.match(/^.*? (?:o(?! nhiem)|tai|khu vuc|khu) /)?.[0] || "";
    places = [clean(s.slice(prefix.length), prefix.length)];
    if (/^(?:thoi tiet|mua|co mua|hom nay|nhiet do|aqi|khong khi|ngap lut|ket xe)(?: (?:hom nay|the nao|nhu the nao|khong|hay khong|co mua|ra sao|hien tai))*$/.test(s)) places = [];
  }
  return {places, weather, air, flood, traffic, motorcycle: /xe may/.test(s)};
}

// Project onto each road segment in local metric coordinates.
export function nearPath([x,y]: Point, path: Point[], radius: number) {
  const scale = Math.cos(y * Math.PI / 180);
  return path.some(([a,b], i) => {
    const [c,d] = path[i+1] || path[i];
    const dx = (c-a)*scale, dy = d-b, px = (x-a)*scale, py = y-b;
    const t = Math.max(0, Math.min(1, (px*dx+py*dy)/(dx*dx+dy*dy || 1)));
    return Math.hypot(px-t*dx, py-t*dy)*111320 <= radius;
  });
}

export function samples(path: Point[]): Point[] {
  if (path.length === 1) return path;
  const lengths = path.map(([x,y],i) => i ? Math.hypot((x-path[i-1][0])*Math.cos(y*Math.PI/180), y-path[i-1][1]) : 0);
  const total = lengths.reduce((a,b) => a+b,0);
  const count = Math.min(6, Math.max(2, Math.ceil(total*111/3)));
  return Array.from({length:count+1}, (_,n): Point => {
    let left = total*n/count;
    for(let i=1;i<path.length;i++){
      if(left <= lengths[i] && lengths[i]){
        const [x,y] = path[i-1], t = left/lengths[i];
        return [x+t*(path[i][0]-x), y+t*(path[i][1]-y)];
      }
      left -= lengths[i];
    }
    return path[path.length-1];
  });
}
