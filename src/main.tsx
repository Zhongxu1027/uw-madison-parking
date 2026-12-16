import { createRoot } from "react-dom/client";
import ParkingPage from "./ParkingPage";
import { countEvent } from "./analytics";
import "./styles.css";

countEvent("page-open");
createRoot(document.getElementById("root")!).render(<ParkingPage />);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("./sw.js").catch(() => {
      // Private browsing and managed devices may disable offline storage.
    });
  });
}
