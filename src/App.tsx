import { useRoute } from "./store";
import { Shell } from "./ui/chrome";
import { Brief, Cases, Start } from "./screens/Front";
import { World } from "./screens/World";
import { Play } from "./screens/Play";
import { Close, DebriefScreen, Replay } from "./screens/After";
import { Behind, Profile, Settings } from "./screens/More";
import { ShiftScreen } from "./screens/Shift";

export function App() {
  const [page, arg] = useRoute();
  let screen;
  switch (page) {
    case undefined: screen = <Start />; break;
    case "town": screen = <World place="town" />; break;
    case "clinic": screen = <World place="clinic" />; break;
    case "cases": screen = <Cases />; break;
    case "brief": screen = <Brief id={arg ?? ""} />; break;
    case "play": screen = <Play step={arg ?? "ask"} />; break;
    case "close": screen = <Close />; break;
    case "debrief": screen = <DebriefScreen id={arg ?? ""} />; break;
    case "replay": screen = <Replay id={arg ?? ""} />; break;
    case "shift": screen = <ShiftScreen />; break;
    case "profile": screen = <Profile />; break;
    case "behind": screen = <Behind />; break;
    case "settings": screen = <Settings />; break;
    default: screen = <Start />;
  }
  return <Shell>{screen}</Shell>;
}
