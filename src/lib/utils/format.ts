const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const formatDateTime = (d: Date | string | null | undefined) => (d ? dateFmt.format(new Date(d)) : "—");
export const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);
