export interface SlotRange { from: string; to: string; tokensPerSlot: number }
export function parseSlotTime(t: string): number {
  const [time, period] = t.split(" ");
  let [h, m] = time.split(":").map(Number);
  if (period === "PM" && h !== 12) h += 12;
  if (period === "AM" && h === 12) h = 0;
  return h * 60 + m;
}
export function generateSlotsFromRanges(ranges: SlotRange[]) {
  const slots: { time: string; maxPatients: number; bookedPatients: number; isActive: boolean }[] = [];
  const seen = new Set<string>();
  for (const range of ranges) {
    const from = parseSlotTime(range.from);
    let to = parseSlotTime(range.to);
    if (to <= from) to += 1440;
    for (let t = from; t < to; t += 30) {
      const h = Math.floor((t % 1440) / 60), m = t % 60;
      const time = `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
      if (!seen.has(time)) { seen.add(time); slots.push({ time, maxPatients: range.tokensPerSlot, bookedPatients: 0, isActive: true }); }
    }
  }
  return slots.sort((a, b) => parseSlotTime(a.time) - parseSlotTime(b.time));
}
export function validateSlotRanges(ranges: SlotRange[]): string | null {
  if (!ranges.length) return "At least one session is required";
  const minutes = new Set<number>();
  for (const range of ranges) if (parseSlotTime(range.from) === parseSlotTime(range.to)) return "'From' and 'To' times cannot be the same";
  for (const range of ranges) {
    if (!Number.isInteger(range.tokensPerSlot) || range.tokensPerSlot < 1) return "Tokens must be a positive whole number";
    const from = parseSlotTime(range.from);
    let to = parseSlotTime(range.to);
    if (!Number.isFinite(from) || !Number.isFinite(to)) return "Choose valid session times";
    if (to <= from) to += 1440;
    for (let t = from; t < to; t++) {
      if (minutes.has(t % 1440)) return "Sessions overlap. Choose separate working hours";
      minutes.add(t % 1440);
    }
  }
  return null;
}