import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    return user;
  },
});

export const upsertCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    const name = identity.name ?? identity.givenName ?? "User";
    const email = identity.email ?? "";
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        email,
      });
      return existing._id;
    }
    const userId = await ctx.db.insert("users", {
      clerkId: identity.tokenIdentifier,
      name,
      email,
      role: "DataEntry",
      // New sign-ups wait for a Campaign Director to activate them.
      status: "Inactive",
      createdAt: Date.now(),
    });
    return userId;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];
    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    if (!currentUser || currentUser.status !== "Active") return [];
    if (currentUser.role !== "CampaignDirector") return [];
    return await ctx.db.query("users").take(100);
  },
});

export const updateRole = mutation({
  args: {
    userId: v.id("users"),
    role: v.union(
      v.literal("CampaignDirector"),
      v.literal("DevelopmentOfficer"),
      v.literal("BoardMember"),
      v.literal("DataEntry")
    ),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    if (!currentUser || currentUser.status !== "Active") throw new Error("User not found");
    if (currentUser.role !== "CampaignDirector") throw new Error("Unauthorized");
    await ctx.db.patch(args.userId, { role: args.role });
  },
});

export const updateStatus = mutation({
  args: {
    userId: v.id("users"),
    status: v.union(v.literal("Active"), v.literal("Inactive")),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    const currentUser = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.tokenIdentifier))
      .unique();
    if (!currentUser || currentUser.status !== "Active") throw new Error("User not found");
    if (currentUser.role !== "CampaignDirector") throw new Error("Unauthorized");
    await ctx.db.patch(args.userId, { status: args.status });
  },
});

// Bootstrap the first Campaign Director in a fresh deployment. Not callable from
// the browser; run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateDirector '{"email":"director@example.org"}' --prod
export const activateDirector = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("users").take(1000)).filter(
      (u) => u.email.toLowerCase() === args.email.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    await ctx.db.patch(matches[0]._id, { role: "CampaignDirector", status: "Active" });
    return matches[0]._id;
  },
});
