// The database stores UTC as "YYYY-MM-DD HH:MM:SS" with no zone marker, which
// `new Date()` would read as local time. Full ISO values pass through.
// A date-only value is a calendar day, so it is read as local midnight.
export const parseDbDate = (value: string | number | Date): Date => {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00`);
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(value)) {
      return new Date(value.replace(" ", "T") + "Z");
    }
  }
  return new Date(value);
};
