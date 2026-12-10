import {createRoot} from "react-dom/client";
import {Progress} from "./21st/progress";

const container = document.getElementById("journey-progress")!;
const root = createRoot(container);
export function updateJourney(value: number, max: number) {
  root.render(<Progress className="route-progress" value={value} max={max} aria-label="Besuchte Stationen"/>);
}
