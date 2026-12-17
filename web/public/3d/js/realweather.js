// What the real weather in Karviná says about snow (Open-Meteo, asked from the browser like the /pocasi page does:
// no key, CORS open). The map shows snow only when this report has it: snow falling (a snow weather code or snowfall in the
// hour) and snow lying (the model's snow depth). Nothing is guessed from the season: no answer yet, a failed request, data
// older than STALE_MS or a simulated time outside the report (2 days back, 7 ahead) all mean "no snow".
const URL = 'https://api.open-meteo.com/v1/forecast?latitude=49.854&longitude=18.543&hourly=snowfall,snow_depth,weather_code,temperature_2m'
  + '&past_days=2&forecast_days=7&timeformat=unixtime&timezone=Europe%2FPrague';
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);    // WMO: snow fall slight/moderate/heavy, snow grains, snow showers slight/heavy
const HEAVY_CODES = new Set([75, 86]);
const STALE_MS = 3 * 3600e3;                             // an answer older than this is not trusted (the page refetches every 20 minutes)
const REFRESH_MS = 20 * 60e3;

export class RealWeather {
  constructor() { this.ok = false; this.t0 = 0; this.step = 3600e3; this.fall = []; this.depth = []; this.code = []; this.temp = []; this.loadedAt = 0; this.error = null; this.hooks = []; }
  // one request; a failure keeps the last good answer (it goes stale by itself)
  async load() {
    try {
      const r = await fetch(URL, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(), h = j && j.hourly;
      if (!h || !Array.isArray(h.time) || h.time.length < 24 || !Array.isArray(h.snowfall) || !Array.isArray(h.snow_depth) || !Array.isArray(h.weather_code)) throw new Error('unexpected answer');
      this.t0 = h.time[0] * 1000; this.step = (h.time[1] - h.time[0]) * 1000 || 3600e3;
      this.fall = h.snowfall; this.depth = h.snow_depth; this.code = h.weather_code; this.temp = Array.isArray(h.temperature_2m) ? h.temperature_2m : [];
      this.loadedAt = Date.now(); this.ok = true; this.error = null;
    } catch (e) { this.error = String(e && e.message || e); }
    for (const f of this.hooks) f(this);
    return this.ok;
  }
  start() { this.load(); setInterval(() => this.load(), REFRESH_MS); }
  // the report for a simulated moment: { weather: null | 'snow' | 'blizzard', cover: 0..1, temp }, or null when there is no report for it
  at(utcMs) {
    if (!this.ok || Date.now() - this.loadedAt > STALE_MS) return null;
    const i = Math.round((utcMs - this.t0) / this.step);
    if (i < 0 || i >= this.code.length) return null;
    const fall = this.fall[i] || 0, depth = this.depth[i] || 0, code = this.code[i];
    let weather = null;
    if (SNOW_CODES.has(code) || fall > 0) weather = HEAVY_CODES.has(code) || fall >= 1.5 ? 'blizzard' : 'snow';   // fall: cm in the hour
    // lying snow: a thin patchy layer from half a centimetre, closed from about 14 cm
    const cover = depth >= 0.005 ? Math.min(1, 0.3 + depth * 5) : 0;
    const t = this.temp[i];
    return { weather, cover, temp: Number.isFinite(t) ? t : null };      // temp: the air temperature (°C) of that hour, null when the report has none
  }
  // for the settings panel
  describe(utcMs) {
    const r = this.at(utcMs);
    if (!r) return this.ok ? 'bez hlášení pro tento čas' : (this.error ? 'bez dat' : 'načítá se');
    return r.weather ? (r.weather === 'blizzard' ? 'sněží hustě' : 'sněží') : r.cover > 0 ? 'sníh leží, nesněží' : 'bez sněhu';
  }
}
