import { render } from "preact";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/figtree/wght-italic.css";
import "@fontsource-variable/gabarito/wght.css";
import "./styles.css";
import { Provider } from "./core/app";
import { register } from "./core/updates";
import { Shell } from "./pages/shell";

register();
render(<Provider><Shell /></Provider>, document.getElementById("app")!);
