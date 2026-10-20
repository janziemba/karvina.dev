import { KARVINA } from './weather';

/**
 * ČHMÚ's radar composite of the Czech Republic as a PNG (the 2 km "PseudoCAPPI" product, the one ČHMÚ itself uses
 * to estimate rain at the ground), one frame every five minutes. The image is a Web Mercator (EPSG:3857) grid of
 * 1×1 km cells, 680×460 px, whose edges are the extent below (ČHMÚ's radar description, "whole image"). Only
 * the part up to 19.624° E and down from 51.458° N is map; the strips beyond it are vertical sections.
 *
 * `opendata.chmi.cz` sends no CORS headers, but a plain `<img>` does not need them, so the browser loads the
 * frames directly. It also cannot list the directory, so frame names are computed from the clock.
 */
const RADAR_DIRECTORY = 'https://opendata.chmi.cz/meteorology/weather/radar/composite/pseudocappi2km/png/';
export const RADAR_LEGEND_URL = 'https://opendata.chmi.cz/meteorology/weather/radar/scl/scl-dbz-mmh.png';
/** The legend picture's own size. */
export const RADAR_LEGEND_SIZE = { width: 56, height: 236 } as const;

export const RADAR_IMAGE = { width: 680, height: 460 } as const;
export const RADAR_EXTENT = { west: 11.267, east: 20.77, south: 48.047, north: 52.167 } as const;
export const RADAR_STEP_MS = 5 * 60_000;

const EARTH_RADIUS = 6_378_137;

function mercatorX(lon: number): number {
  return (lon * Math.PI * EARTH_RADIUS) / 180;
}

function mercatorY(lat: number): number {
  return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * EARTH_RADIUS;
}

/** Where a place lies in the frame, in image pixels from its top-left corner (fractions included). */
export function radarPixel(lon: number, lat: number): { x: number; y: number } {
  const { west, east, south, north } = RADAR_EXTENT;
  const x0 = mercatorX(west);
  const y1 = mercatorY(north);
  return {
    x: ((mercatorX(lon) - x0) / (mercatorX(east) - x0)) * RADAR_IMAGE.width,
    y: ((y1 - mercatorY(lat)) / (y1 - mercatorY(south))) * RADAR_IMAGE.height,
  };
}

/** How many image pixels span `km` on the ground at this latitude (Mercator stretches distances by 1/cos(lat)). */
export function radarKmToPixels(km: number, lat: number): number {
  const metresPerPixel = ((mercatorX(RADAR_EXTENT.east) - mercatorX(RADAR_EXTENT.west)) / RADAR_IMAGE.width) * Math.cos((lat * Math.PI) / 180);
  return (km * 1000) / metresPerPixel;
}

/** The piece of the frame the page shows: about 120 × 80 km around Karviná (a cell is about 1 km). */
export const RADAR_WINDOW = { width: 120, height: 80 } as const;

/** Top-left corner of the window in image pixels, and where a place falls inside it as fractions 0–1. */
export function radarWindow(): { left: number; top: number } {
  const c = radarPixel(KARVINA.lon, KARVINA.lat);
  return { left: c.x - RADAR_WINDOW.width / 2, top: c.y - RADAR_WINDOW.height / 2 };
}

export function radarPlaceFraction(lon: number, lat: number): { x: number; y: number } {
  const w = radarWindow();
  const p = radarPixel(lon, lat);
  return { x: (p.x - w.left) / RADAR_WINDOW.width, y: (p.y - w.top) / RADAR_WINDOW.height };
}

/** Towns drawn on the map for orientation; none is closer than ~20 km to Karviná, whose own marker is separate. */
export const RADAR_PLACES = [
  { name: 'Ostrava', lat: 49.8209, lon: 18.2625 },
  { name: 'Opava', lat: 49.9387, lon: 17.9026 },
  { name: 'Frýdek-Místek', lat: 49.6819, lon: 18.3673 },
  { name: 'Třinec', lat: 49.6776, lon: 18.6708 },
  { name: 'Rybnik', lat: 50.0971, lon: 18.5463 },
  { name: 'Bielsko-Biała', lat: 49.8224, lon: 19.0584 },
] as const;

const two = (n: number) => String(n).padStart(2, '0');

/** `pacz2gmaps3.z_cappi020.20261018.1155.0.png`: the frame whose time is `at`, in UTC. */
export function radarFrameName(at: Date): string {
  const day = `${at.getUTCFullYear()}${two(at.getUTCMonth() + 1)}${two(at.getUTCDate())}`;
  return `pacz2gmaps3.z_cappi020.${day}.${two(at.getUTCHours())}${two(at.getUTCMinutes())}.0.png`;
}

export function radarFrameUrl(at: Date): string {
  return RADAR_DIRECTORY + radarFrameName(at);
}

/**
 * The frames to try, oldest first: `count` five-minute steps ending `lagSteps` before the current step. A frame
 * is published about when its time arrives, so the newest slot may not exist yet; the caller drops frames that
 * fail to load.
 */
export function radarFrames(now: Date, count = 7, lagSteps = 1): Date[] {
  const newest = Math.floor(now.getTime() / RADAR_STEP_MS) * RADAR_STEP_MS - lagSteps * RADAR_STEP_MS;
  return Array.from({ length: count }, (_, i) => new Date(newest - (count - 1 - i) * RADAR_STEP_MS));
}
