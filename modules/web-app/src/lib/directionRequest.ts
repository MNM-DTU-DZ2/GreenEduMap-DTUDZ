export function directionRequest(text:string, explicit=false){
  const input=text.trim().replace(/[?!.]+$/,"");
  const prefix=/^(?:(?:hãy|giúp tôi|làm ơn|greenbot|cho tôi|tôi muốn|mình muốn|tôi cần|tôi đang muốn|mình cần|cho mình)[ ,]+)*(?:(?:chỉ|dẫn|tìm|hướng dẫn|chỉ dẫn|chi|dan|tim) (?:cho tôi |tôi )?(?:đường đi|đường|duong di|duong|lộ trình|tuyến đường)(?: cho tôi)?|lộ trình|đường đi|đi đến|đi tới|đi từ|đưa tôi đến|đi|tìm đường đến|đến|tới|dẫn tôi đến|navigate to|directions to)(?:\s+|$)/iu;
  const match=input.match(prefix);
  const place=/^(?:\d+[a-z]?\s+|đại học |trường |đh |đại học|nhà thờ |bảo tàng |khách sạn |quảng trường |siêu thị |vincom |big c |khu đô thị |sân bay |bến xe |cầu |chợ |bệnh viện |công viên |ga |bãi biển |siêu thị |nhà ga |đường |dtu$)/iu.test(input);
  if(!match && !explicit && !(/^từ .+ (đến|tới|sang) /iu.test(input)) && !(place&&!/[?]|thời tiết|ô nhiễm|mưa|nhiệt độ|aqi|ùn tắc|ngập|ở đâu|thế nào/iu.test(text)))return null;
  const raw=input.slice(match?.[0].length||0).replace(/^(?:đến|tới|đi đến|đi tới|den|toi|từ|tu)\s+/iu,"").replace(/\s+(?:bằng xe máy|bằng ô tô|nhanh nhất|ngắn nhất|né kẹt xe|tránh ùn tắc)$/iu,"");
  const cleaned=raw.replace(/^(?:nhanh nhất|ngắn nhất|tốt nhất)\s+(?:(?:từ|đến|tới)\s+)?/iu,"").replace(/\s+(?:bằng xe máy|bằng ô tô|nhanh nhất|ngắn nhất)$/iu,"");
  const parts=cleaned.split(/\s+(?:đến|tới|sang|den|->|→)\s+/iu);
  const to=parts.pop()?.trim()||"";
  return "nav="+encodeURIComponent(to)+"&from="+encodeURIComponent(parts.join(" "))+"&mode="+(/xe máy/iu.test(input)?"motorcycle":"car");
}
