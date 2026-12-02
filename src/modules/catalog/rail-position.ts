export function railDestination(positions: number[], current: number, maximum: number, direction: 1 | -1) {
  if (maximum <= 1) return 0;
  if (direction === 1) {
    if (current >= maximum - 2) return 0;
    return Math.min(maximum, positions.find(position => position > current + 2) ?? maximum);
  }
  if (current <= 2) return maximum;
  return Math.max(0, positions.findLast(position => position < current - 2) ?? 0);
}
