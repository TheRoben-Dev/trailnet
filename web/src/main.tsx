import { render } from "preact";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/400-italic.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "./styles.css";
import { Provider } from "./core/app";
import { register } from "./core/updates";
import { Shell } from "./pages/shell";

register();
render(<Provider><Shell /></Provider>, document.getElementById("app")!);
