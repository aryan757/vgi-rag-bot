import { and, count, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  dailyUsage,
  knowledgeBases,
  type UserProfile,
  userProfiles,
} from "@/lib/db/schema";

// On the Free plan: at most FREE_KB_LIMIT knowledge bases, each holding at most
// FREE_DOC_LIMIT documents, and FREE_DAILY_QUESTION_LIMIT questions per day.
const FREE_DOC_LIMIT = Number.parseInt(process.env.FREE_DOC_LIMIT || "5", 10);
const FREE_KB_LIMIT = Number.parseInt(process.env.FREE_KB_LIMIT || "2", 10);
const FREE_DAILY_QUESTION_LIMIT = Number.parseInt(
  process.env.FREE_DAILY_QUESTION_LIMIT || "50",
  10
);

function todayUTC(): string {
  return new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
}

/**
 * Fetch a user's profile, auto-creating it on first access. `email` is stored
 * when available so billing/portal flows have it later.
 */
export async function getUserProfile(
  userId: string,
  email: string | null | undefined = ""
): Promise<UserProfile> {
  const existing = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, userId),
  });
  if (existing) {
    return existing;
  }

  await db
    .insert(userProfiles)
    .values({ id: userId, email: email ?? "" })
    .onConflictDoNothing();

  const created = await db.query.userProfiles.findFirst({
    where: eq(userProfiles.id, userId),
  });
  // `created` is guaranteed present after the insert above.
  return created as UserProfile;
}

export async function getUserPlan(userId: string): Promise<"free" | "pro"> {
  const profile = await getUserProfile(userId);
  return profile.plan === "pro" ? "pro" : "free";
}

// How many knowledge bases the user may still create.
export async function checkKbQuota(userId: string) {
  const profile = await getUserProfile(userId);
  const [{ value: current }] = await db
    .select({ value: count() })
    .from(knowledgeBases)
    .where(eq(knowledgeBases.userId, userId));

  if (profile.plan === "pro") {
    return { allowed: true, current, limit: null };
  }
  return { allowed: current < FREE_KB_LIMIT, current, limit: FREE_KB_LIMIT };
}

// Per-knowledge-base document quota (Free = FREE_DOC_LIMIT docs per KB).
export async function checkDocQuota(userId: string, kbId: string) {
  const profile = await getUserProfile(userId);
  const kb = await db.query.knowledgeBases.findFirst({
    where: and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.userId, userId)),
  });
  const current = kb?.docCount ?? 0;

  if (profile.plan === "pro") {
    return { allowed: true, current, limit: null };
  }
  return { allowed: current < FREE_DOC_LIMIT, current, limit: FREE_DOC_LIMIT };
}

export async function checkQuestionQuota(userId: string) {
  const profile = await getUserProfile(userId);
  if (profile.plan === "pro") {
    return { allowed: true, current: 0, limit: null };
  }

  const today = todayUTC();
  const usage = await db.query.dailyUsage.findFirst({
    where: and(eq(dailyUsage.userId, userId), eq(dailyUsage.date, today)),
  });

  const count = usage?.questionCount || 0;
  return {
    allowed: count < FREE_DAILY_QUESTION_LIMIT,
    current: count,
    limit: FREE_DAILY_QUESTION_LIMIT,
  };
}

export async function incrementQuestionCount(userId: string) {
  const today = todayUTC();
  const existing = await db.query.dailyUsage.findFirst({
    where: and(eq(dailyUsage.userId, userId), eq(dailyUsage.date, today)),
  });

  if (existing) {
    await db
      .update(dailyUsage)
      .set({ questionCount: existing.questionCount + 1 })
      .where(and(eq(dailyUsage.userId, userId), eq(dailyUsage.date, today)));
  } else {
    await db
      .insert(dailyUsage)
      .values({ userId, date: today, questionCount: 1 });
  }
}

// Maintain both the per-KB counter (used for quota) and the account-wide
// counter on userProfiles (used for the overall usage display).
export async function incrementDocCount(userId: string, kbId: string) {
  const profile = await getUserProfile(userId);
  await db
    .update(userProfiles)
    .set({ docCount: profile.docCount + 1, updatedAt: new Date() })
    .where(eq(userProfiles.id, userId));

  const kb = await db.query.knowledgeBases.findFirst({
    where: eq(knowledgeBases.id, kbId),
  });
  await db
    .update(knowledgeBases)
    .set({ docCount: (kb?.docCount ?? 0) + 1 })
    .where(eq(knowledgeBases.id, kbId));
}

export async function decrementDocCount(userId: string, kbId: string) {
  const profile = await getUserProfile(userId);
  await db
    .update(userProfiles)
    .set({ docCount: Math.max(0, profile.docCount - 1), updatedAt: new Date() })
    .where(eq(userProfiles.id, userId));

  const kb = await db.query.knowledgeBases.findFirst({
    where: eq(knowledgeBases.id, kbId),
  });
  await db
    .update(knowledgeBases)
    .set({ docCount: Math.max(0, (kb?.docCount ?? 0) - 1) })
    .where(eq(knowledgeBases.id, kbId));
}

export async function getUsageStats(userId: string) {
  const profile = await getUserProfile(userId);
  const today = todayUTC();
  const [usage, [{ value: kbCount }]] = await Promise.all([
    db.query.dailyUsage.findFirst({
      where: and(eq(dailyUsage.userId, userId), eq(dailyUsage.date, today)),
    }),
    db
      .select({ value: count() })
      .from(knowledgeBases)
      .where(eq(knowledgeBases.userId, userId)),
  ]);

  const isPro = profile.plan === "pro";
  return {
    plan: profile.plan as "free" | "pro",
    docCount: profile.docCount,
    docLimitPerKb: isPro ? null : FREE_DOC_LIMIT,
    kbCount,
    kbLimit: isPro ? null : FREE_KB_LIMIT,
    questionsToday: usage?.questionCount || 0,
    questionLimit: isPro ? null : FREE_DAILY_QUESTION_LIMIT,
  };
}
