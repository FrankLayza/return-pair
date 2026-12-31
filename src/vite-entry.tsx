import { createRoot } from "react-dom/client";
import "@fontsource-variable/dm-sans";
import "./index.css";
import { Landing } from "./landing";
import "./style.css";
import { Workshops } from "./workshops";
import { DemoApp } from "./demo-app";

const path = location.pathname;
const demo = /^\/demo\/?$/.test(path);
const inApp = /^\/(app|book)(\/|$)/.test(path);
const halo = path.replace(/\/$/, "") === "/halo";
const route = path.startsWith("/book/")
  ? "buyer"
  : /^\/app\/bookings\/?$/.test(path)
    ? "bookings"
    : /^\/app\/?$/.test(path)
      ? "entry"
      : "merchant";
if (halo) document.title = "USD Halo | Design preview";
if (inApp) document.title = "Return Pair | Workshop checkout";
createRoot(document.getElementById("root")!).render(
  inApp ? (
    <Workshops route={route} bookingId={path.split("/")[2]} />
  ) : demo ? (
    <DemoApp />
  ) : (
    <Landing halo={halo} />
  ),
);
