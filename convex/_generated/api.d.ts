/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as agent from "../agent.js";
import type * as cases from "../cases.js";
import type * as clock from "../clock.js";
import type * as http from "../http.js";
import type * as lib_checkImage from "../lib/checkImage.js";
import type * as lib_lines from "../lib/lines.js";
import type * as lib_observations from "../lib/observations.js";
import type * as lib_photo from "../lib/photo.js";
import type * as lib_story from "../lib/story.js";
import type * as photon from "../photon.js";
import type * as schedule from "../schedule.js";
import type * as usage from "../usage.js";
import type * as vision from "../vision.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  agent: typeof agent;
  cases: typeof cases;
  clock: typeof clock;
  http: typeof http;
  "lib/checkImage": typeof lib_checkImage;
  "lib/lines": typeof lib_lines;
  "lib/observations": typeof lib_observations;
  "lib/photo": typeof lib_photo;
  "lib/story": typeof lib_story;
  photon: typeof photon;
  schedule: typeof schedule;
  usage: typeof usage;
  vision: typeof vision;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  photon: import("@photon-ai/convex/_generated/component.js").ComponentApi<"photon">;
};
