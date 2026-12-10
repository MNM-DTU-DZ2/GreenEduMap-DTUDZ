export function weatherShade(value: number, stops: [number, string][]) {
  if (value <= stops[0][0]) return stops[0][1];
  for (let index = 1; index < stops.length; index++) {
    const [high, upper] = stops[index];
    if (value >= high) continue;
    const [low, lower] = stops[index - 1];
    const weight = (value - low) / (high - low);
    const channels = [1, 3, 5].map((offset) => {
      const start = Number.parseInt(lower.slice(offset, offset + 2), 16);
      const end = Number.parseInt(upper.slice(offset, offset + 2), 16);
      return Math.round(start + (end - start) * weight);
    });
    return `rgb(${channels.join(",")})`;
  }
  return stops[stops.length - 1][1];
}
