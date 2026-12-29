// All appointment dates/times are wall-clock times in Asia/Dhaka,
// regardless of where the server runs (Render runs in UTC).

export function todayInDhaka(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
  }).format(now);
}

export function nowMinutesInDhaka(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return hour * 60 + minute;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

// A slot is in the past if its date is before today (Dhaka), or it is
// today and the slot start time has already been reached.
export function isPastSlot(date: string, slotTime: string): boolean {
  const today = todayInDhaka();
  if (date < today) return true;
  if (date > today) return false;
  return timeToMinutes(slotTime) <= nowMinutesInDhaka();
}
