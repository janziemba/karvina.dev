import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  RADAR_EXTENT,
  RADAR_IMAGE,
  RADAR_PLACES,
  RADAR_STEP_MS,
  RADAR_WINDOW,
  radarFrameName,
  radarFrameUrl,
  radarFrames,
  radarKmToPixels,
  radarPixel,
  radarPlaceFraction,
  radarWindow,
} from '../lib/radar';
import { KARVINA } from '../lib/weather';

const near = (actual: number, expected: number, tolerance: number, what: string) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what}: ${actual} is not within ${tolerance} of ${expected}`);

describe('radar geometry', () => {
  it('maps the corners of ČHMÚ\'s documented extent to the corners of the 680×460 image', () => {
    const topLeft = radarPixel(RADAR_EXTENT.west, RADAR_EXTENT.north);
    const bottomRight = radarPixel(RADAR_EXTENT.east, RADAR_EXTENT.south);
    near(topLeft.x, 0, 0.001, 'left');
    near(topLeft.y, 0, 0.001, 'top');
    near(bottomRight.x, RADAR_IMAGE.width, 0.001, 'right');
    near(bottomRight.y, RADAR_IMAGE.height, 0.001, 'bottom');
  });

  it('puts the end of the map part of the image (19.624° E, 51.458° N) where the black frame lines are drawn (x≈598, y≈82)', () => {
    near(radarPixel(19.624, 48).x, 598, 0.5, 'right edge of the map');
    near(radarPixel(11.267, 51.458).y, 82, 0.5, 'top edge of the map');
  });

  it('puts Karviná at pixel (521, 263), well inside the map part', () => {
    const p = radarPixel(KARVINA.lon, KARVINA.lat);
    near(p.x, 521, 1, 'x');
    near(p.y, 263, 1, 'y');
  });

  it('keeps the 120 × 80 window around Karviná inside the map part, clear of the black frame lines', () => {
    const { left, top } = radarWindow();
    assert.ok(left > 0 && left + RADAR_WINDOW.width < 598, `window ${left}..${left + RADAR_WINDOW.width} crosses the map's right edge`);
    assert.ok(top > 82 && top + RADAR_WINDOW.height < RADAR_IMAGE.height, `window ${top}..${top + RADAR_WINDOW.height} leaves the map`);
  });

  it('centres Karviná in the window and puts every labelled town inside it', () => {
    const c = radarPlaceFraction(KARVINA.lon, KARVINA.lat);
    near(c.x, 0.5, 1e-9, 'x');
    near(c.y, 0.5, 1e-9, 'y');
    for (const p of RADAR_PLACES) {
      const f = radarPlaceFraction(p.lon, p.lat);
      assert.ok(f.x > 0.04 && f.x < 0.96 && f.y > 0.06 && f.y < 0.94, `${p.name} is at ${f.x.toFixed(2)}, ${f.y.toFixed(2)}`);
    }
    // Ostrava lies west and a little south of Karviná, Rybnik north, Bielsko-Biała east.
    assert.ok(radarPlaceFraction(18.2625, 49.8209).x < 0.5);
    assert.ok(radarPlaceFraction(18.5463, 50.0971).y < 0.5);
    assert.ok(radarPlaceFraction(19.0584, 49.8224).x > 0.5);
  });

  it('sees a cell as about one kilometre across at Karviná\'s latitude', () => {
    near(radarKmToPixels(25, KARVINA.lat), 25, 0.5, '25 km');
    near(radarKmToPixels(1, KARVINA.lat), 1, 0.05, '1 km');
  });
});

describe('radar frames', () => {
  it('names a frame by its UTC time, as ČHMÚ does', () => {
    assert.equal(radarFrameName(new Date('2026-10-18T11:55:00Z')), 'pacz2gmaps3.z_cappi020.20261018.1155.0.png');
    assert.equal(radarFrameName(new Date('2026-01-05T00:05:00Z')), 'pacz2gmaps3.z_cappi020.20260105.0005.0.png');
    assert.equal(
      radarFrameUrl(new Date('2026-10-18T11:55:00Z')),
      'https://opendata.chmi.cz/meteorology/weather/radar/composite/pseudocappi2km/png/pacz2gmaps3.z_cappi020.20261018.1155.0.png',
    );
  });

  it('uses UTC, not Prague time: at 11:58 UTC (13:58 in Prague) the newest frame to try is 11:50, one step behind the current slot', () => {
    const frames = radarFrames(new Date('2026-10-18T11:58:30Z'));
    assert.equal(frames.length, 7);
    assert.equal(frames[frames.length - 1].toISOString(), '2026-10-18T11:50:00.000Z');
    assert.equal(frames[0].toISOString(), '2026-10-18T11:20:00.000Z');
  });

  it('steps in five minutes, oldest first, and crosses midnight and month ends', () => {
    const frames = radarFrames(new Date('2026-11-01T00:07:00Z'), 4);
    // 00:07 is in the 00:05 slot, so the newest frame to try (one step of lag) is 00:00.
    assert.deepEqual(frames.map((f) => radarFrameName(f).slice(23, 36)), ['20261031.2345', '20261031.2350', '20261031.2355', '20261101.0000']);
    for (let i = 1; i < frames.length; i++) assert.equal(frames[i].getTime() - frames[i - 1].getTime(), RADAR_STEP_MS);
  });

  it('can be asked for the newest slot itself (no lag) and for a different number of frames', () => {
    const frames = radarFrames(new Date('2026-10-18T11:58:30Z'), 3, 0);
    assert.deepEqual(frames.map((f) => f.toISOString()), ['2026-10-18T11:45:00.000Z', '2026-10-18T11:50:00.000Z', '2026-10-18T11:55:00.000Z']);
  });
});
