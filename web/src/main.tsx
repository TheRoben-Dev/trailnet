import { render } from "preact";
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/figtree/wght-italic.css";
import "@fontsource-variable/gabarito/wght.css";
import "./styles.css";
import { Provider } from "./core/app";
import { listen, renew } from "./core/push";
import { register } from "./core/updates";
import { Shell } from "./pages/shell";

register();
listen();
void renew();
render(<Provider><Shell /></Provider>, document.getElementById("app")!);
