/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as acknowledgments from "../acknowledgments.js";
import type * as campaignPhases from "../campaignPhases.js";
import type * as campaigns from "../campaigns.js";
import type * as cultivationActivities from "../cultivationActivities.js";
import type * as dashboard from "../dashboard.js";
import type * as donors from "../donors.js";
import type * as exporter from "../exporter.js";
import type * as gifts from "../gifts.js";
import type * as households from "../households.js";
import type * as importer from "../importer.js";
import type * as insights from "../insights.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_dedupe from "../lib/dedupe.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_giving from "../lib/giving.js";
import type * as lib_letters from "../lib/letters.js";
import type * as milestones from "../milestones.js";
import type * as orgSettings from "../orgSettings.js";
import type * as outbox from "../outbox.js";
import type * as pledges from "../pledges.js";
import type * as seed from "../seed.js";
import type * as statements from "../statements.js";
import type * as today from "../today.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  acknowledgments: typeof acknowledgments;
  campaignPhases: typeof campaignPhases;
  campaigns: typeof campaigns;
  cultivationActivities: typeof cultivationActivities;
  dashboard: typeof dashboard;
  donors: typeof donors;
  exporter: typeof exporter;
  gifts: typeof gifts;
  households: typeof households;
  importer: typeof importer;
  insights: typeof insights;
  "lib/auth": typeof lib_auth;
  "lib/dedupe": typeof lib_dedupe;
  "lib/email": typeof lib_email;
  "lib/giving": typeof lib_giving;
  "lib/letters": typeof lib_letters;
  milestones: typeof milestones;
  orgSettings: typeof orgSettings;
  outbox: typeof outbox;
  pledges: typeof pledges;
  seed: typeof seed;
  statements: typeof statements;
  today: typeof today;
  users: typeof users;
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

export declare const components: {};
