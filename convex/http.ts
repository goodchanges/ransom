import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { components } from "./_generated/api";
import { httpRouter } from "convex/server";
import { photon } from "./photon";

const http = httpRouter();
photon.registerRoutes(http);
registerStaticRoutes(http, components.staticHosting);
export default http;
