import type { QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";

// Shared access helpers. Same rules as the inline checks in the older modules:
// a signed-in user only counts once a Campaign Director has activated them, and
// Development Officers only see the donors assigned to them.

export type Role = Doc<"users">["role"];

export const STAFF_ROLES: Role[] = ["CampaignDirector", "DevelopmentOfficer", "DataEntry"];

/** The signed-in, Active user, or null. MutationCtx is accepted too. */
export async function getActiveUser(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
    .unique();
  if (!user || user.status !== "Active") return null;
  return user;
}

/** Active user whose role is in `roles`, or null. For queries that fail closed. */
export async function getUserWithRole(
  ctx: QueryCtx,
  roles: Role[]
): Promise<Doc<"users"> | null> {
  const user = await getActiveUser(ctx);
  if (!user || !roles.includes(user.role)) return null;
  return user;
}

/** Active user whose role is in `roles`; throws otherwise. For mutations. */
export async function requireRole(ctx: QueryCtx, roles: Role[]): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Unauthenticated");
  const user = await getActiveUser(ctx);
  if (!user) throw new Error("User not found");
  if (!roles.includes(user.role)) throw new Error("Unauthorized");
  return user;
}

/** Whether this user may see (and work) this donor record. */
export function canSeeDonor(user: Doc<"users">, donor: Doc<"donors">): boolean {
  if (user.role === "BoardMember") return false;
  if (user.role === "DevelopmentOfficer") return donor.assignedOfficerId === user._id;
  return true;
}

export function donorDisplayName(donor: Doc<"donors">): string {
  const person = `${donor.firstName} ${donor.lastName}`.trim();
  if (donor.donorType !== "Individual" && donor.organizationName) return donor.organizationName;
  return person || donor.organizationName || "Unnamed donor";
}

/** Strict YYYY-MM-DD check for date strings arriving from the client. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Trim and cap free text from the client. Returns undefined for blank. */
export function cleanText(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, max);
}
