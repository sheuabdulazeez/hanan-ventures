// The database stores UTC as "YYYY-MM-DD HH:MM:SS" with no zone marker, which
// `new Date()` would read as local time. Full ISO and date-only values pass through.
export const parseDbDate = (value: string | number | Date): Date =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)
    ? new Date(value.replace(" ", "T") + "Z")
    : new Date(value);
