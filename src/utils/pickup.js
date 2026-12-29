export function localDate(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0')].join('-');
}

export function suggestedPickup(now, hours) {
  // Leave time to finish searching before the booking cutoff.
  const slot = 15 * 60_000;
  const earliest = now.getTime() + hours * 3600_000;
  const pickup = new Date(hours ? Math.ceil((earliest + 5 * 60_000) / slot) * slot : earliest);
  return { date: localDate(pickup), time: pickup.toTimeString().slice(0, 5) };
}
