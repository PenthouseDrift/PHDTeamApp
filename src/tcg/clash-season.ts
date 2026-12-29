/** Monthly ranked progression. No extra currency is paid from this track. */
const divisions = ["Rookie", "Club", "Pro", "Elite", "Champion"];
const thresholds = [0, 30, 80, 160, 300];
export function divisionFor(points: number) {
  const index = thresholds.filter((n) => n <= Math.max(0, points)).length - 1;
  return { title: divisions[index], start: thresholds[index], next: thresholds[index + 1] ?? null };
}
export function seasonResult(previous: number, won: boolean, corners: number) {
  return Math.max(0, previous + (won ? (corners === 3 ? 13 : 10) : -3));
}
