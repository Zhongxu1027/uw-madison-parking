// HTTP Retry-After may be delay seconds or an absolute HTTP date.
export function retryAfter(value: string | null, now: number) {
  if (!value) return 0;
  const text = value.trim();
  const at = /^\d+$/.test(text) ? now + Number(text) * 1000 :
    /[a-z]/i.test(text) ? Date.parse(text) : NaN;
  return Number.isFinite(at) && at > now ? Math.min(at, 8.64e15) : 0;
}
