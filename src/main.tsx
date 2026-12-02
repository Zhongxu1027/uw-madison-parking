import { createRoot } from "react-dom/client";
import ParkingPage from "./ParkingPage";
import { countEvent } from "./analytics";
import "./styles.css";

countEvent("page-open");
createRoot(document.getElementById("root")!).render(<ParkingPage />);
