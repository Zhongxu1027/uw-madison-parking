import { useRef, useState, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { getDriveTimes, type Trip } from "./drive-times";
import type { Coordinates, Garage } from "./parking";
import type { Language } from "./language";

const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
export function useDriveTimes() {
  const [origin, setOrigin] = useState<Coordinates>();
  const [trip, setTrip] = useState<Trip>();
  const [status, setStatus] = useState<"idle" | "directions" | "locating" | "routing" | "denied" | "noLocation" | "noRoutes">("idle");
  const sequence = useRef(0);
  function clear() {
    sequence.current++;
    setTrip(undefined);
    setOrigin(undefined);
    setStatus("idle");
  }
  function locate(garages: Garage[]) {
    clear();
    const request = sequence.current;
    if (!navigator.geolocation) { setStatus("noLocation"); return; }
    setStatus("locating");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (request !== sequence.current) return;
      setOrigin([coords.longitude, coords.latitude]);
      if (!mapsKey) { setStatus("directions"); return; }
      setStatus("routing");
      try {
        const result = await getDriveTimes(mapsKey, coords, garages);
        if (request !== sequence.current) return;
        setTrip(result.durations.size ? result : undefined);
        setStatus(result.durations.size ? "idle" : "noRoutes");
      } catch {
        if (request === sequence.current) setStatus("noRoutes");
      }
    }, error => {
      if (request === sequence.current) setStatus(error.code === 1 ? "denied" : "noLocation");
    }, { timeout: 10000, maximumAge: 60000 });
  }
  return { trip, origin, status, locate, clear };
}

const labels = {
  en: {
    title: "Drive time to each garage", action: "Use my location", update: "Update location",
    prompt: "Share your location with Google Maps to estimate your drive.",
    locating: "Finding your location…", routing: "Checking driving routes…",
    denied: "Location access is off. You can still open directions for each garage.",
    noLocation: "Your location is unavailable. Try again or open directions for a garage.",
    noRoutes: "No driving times found. Showing current parking recommendations.",
    notConfigured: "Add your location to a garage’s Google Maps directions to see your drive time.",
    directions: "Start point added. Open “Drive to garage” for your Google Maps ETA. Cards show current spaces and rates.",
    active: "Drive times from Google Maps · Madison local time. Spaces shown are current counts. Arrival forecasts are unavailable.",
    clear: "Clear location",
  },
  "zh-CN": {
    title: "到各车库的车程", action: "使用我的位置", update: "更新位置",
    prompt: "与 Google Maps 共享你的位置，估算开车到各车库的时间。",
    locating: "正在获取位置…", routing: "正在查询开车路线…",
    denied: "未获定位权限。你仍可打开各车库的导航。",
    noLocation: "暂时无法获取位置。可重试或打开车库导航。",
    noRoutes: "未查到开车时间，显示当前停车推荐。",
    notConfigured: "将当前位置设为导航起点，打开车库的 Google Maps 路线即可查看车程。",
    directions: "已设置起点。点选「驾车到库」可在 Google Maps 查看抵达时间。卡片显示当前空位与费率。",
    active: "车程来自 Google Maps，抵达时间以麦迪逊当地时间显示。空位显示当前观测值，暂无抵达时空位预测。",
    clear: "清除位置",
  },
};
export function TripControls({ language, drive, garages, children }: {
  language: Language; drive: ReturnType<typeof useDriveTimes>; garages: Garage[]; children?: ReactNode;
}) {
  const t = labels[language];
  const pending = drive.status === "locating" || drive.status === "routing";
  const detail = drive.status === "idle" ? (drive.trip ? t.active : mapsKey ? t.prompt : t.notConfigured) : t[drive.status];
  return <div className="trip-controls">
    <div><strong><LocateFixed size={17} aria-hidden="true" />{t.title}</strong>
      <p role="status">{detail}</p></div>
    <div className="trip-actions"><button type="button" disabled={pending || !garages.length}
      onClick={() => drive.locate(garages)}>{drive.origin ? t.update : t.action}</button>
      {drive.origin && <button type="button" onClick={drive.clear}>{t.clear}</button>}{children}</div>
  </div>;
}
