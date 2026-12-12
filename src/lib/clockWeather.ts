import type { ClockWeatherContext } from "../types";

const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

let cachedWeather: {
  summary: string;
  temperatureLabel: string;
  fetchedAt: number;
} | null = null;

function describeWmoCode(code: number): string {
  if (code === 0) return "clear skies";
  if (code === 1 || code === 2) return "partly cloudy skies";
  if (code === 3) return "overcast clouds";
  if (code === 45 || code === 48) return "foggy air";
  if (code >= 51 && code <= 57) return "light drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain outside";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow flurries";
  if (code >= 95) return "thunderstorms";
  return "mild conditions";
}

export function getLocalClockContext(date = new Date()): ClockWeatherContext {
  const hour = date.getHours();
  let daypart: ClockWeatherContext["daypart"] = "evening";
  if (hour >= 0 && hour < 5) {
    daypart = "late night";
  } else if (hour >= 5 && hour < 8) {
    daypart = "early morning";
  } else if (hour >= 8 && hour < 12) {
    daypart = "morning";
  } else if (hour >= 12 && hour < 17) {
    daypart = "afternoon";
  } else if (hour >= 17 && hour < 22) {
    daypart = "evening";
  } else {
    daypart = "late night";
  }

  let timeLabel = "";
  try {
    timeLabel = new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch {
    const h12 = hour % 12 || 12;
    const mins = String(date.getMinutes()).padStart(2, "0");
    timeLabel = `${h12}:${mins} ${hour >= 12 ? "PM" : "AM"}`;
  }

  return {
    timeLabel,
    daypart,
  };
}

function getBrowserCoordinates(timeoutMs = 2800): Promise<{ lat: number; lon: number } | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
          });
        },
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(null);
        },
        {
          enableHighAccuracy: false,
          timeout: timeoutMs,
          maximumAge: WEATHER_CACHE_TTL_MS,
        },
      );
    } catch {
      window.clearTimeout(timer);
      resolve(null);
    }
  });
}

let inFlightWeather: Promise<{ summary: string; temperatureLabel: string } | null> | null = null;

async function getApproxIpCoordinates(
  timeoutMs = 2400,
): Promise<{ lat: number; lon: number } | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch("https://get.geojs.io/v1/ip/geo.json", {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      latitude?: string | number;
      longitude?: string | number;
    };
    const lat = Number(json.latitude);
    const lon = Number(json.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon };
  } catch {
    return null;
  }
}

async function resolveWeatherSnapshot(): Promise<{
  summary: string;
  temperatureLabel: string;
} | null> {
  if (cachedWeather && Date.now() - cachedWeather.fetchedAt < WEATHER_CACHE_TTL_MS) {
    return {
      summary: cachedWeather.summary,
      temperatureLabel: cachedWeather.temperatureLabel,
    };
  }
  if (inFlightWeather) {
    return inFlightWeather;
  }

  inFlightWeather = (async () => {
    try {
      const coords =
        (await getBrowserCoordinates(2200)) ?? (await getApproxIpCoordinates(2400));
      if (!coords) return null;

      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3200);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        coords.lat.toFixed(3),
      )}&longitude=${encodeURIComponent(
        coords.lon.toFixed(3),
      )}&current=temperature_2m,weather_code&temperature_unit=fahrenheit`;

      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) return null;

      const json = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          weather_code?: number;
        };
      };

      const temp = json.current?.temperature_2m;
      const code = json.current?.weather_code;
      if (typeof temp !== "number" || !Number.isFinite(temp)) {
        return null;
      }

      const tempRounded = Math.round(temp);
      const desc = typeof code === "number" ? describeWmoCode(code) : "mild weather";
      const summary = `${tempRounded}°F with ${desc}`;
      const temperatureLabel = `${tempRounded}°F`;

      cachedWeather = {
        summary,
        temperatureLabel,
        fetchedAt: Date.now(),
      };

      return { summary, temperatureLabel };
    } catch {
      return null;
    } finally {
      inFlightWeather = null;
    }
  })();

  return inFlightWeather;
}

export async function fetchClockWeatherContext(
  _enableWeather = true,
): Promise<ClockWeatherContext> {
  const base = getLocalClockContext();
  if (typeof window === "undefined") {
    return base;
  }

  const weather = await resolveWeatherSnapshot();
  if (!weather) return base;

  return {
    ...base,
    weatherSummary: weather.summary,
    temperatureLabel: weather.temperatureLabel,
  };
}
