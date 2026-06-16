import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dailyUsage, type UserProfile, userProfiles } from "@/lib/db/schema";

const FREE_DOC_LIMIT = Number.parseInt(process.env.FREE_DOC_LIMIT || "5", 10);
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

export async function checkDocQuota(userId: string) {
  const profile = await getUserProfile(userId);
  if (profile.plan === "pro") {
    return { allowed: true, current: profile.docCount, limit: null };
  }
  return {
    allowed: profile.docCount < FREE_DOC_LIMIT,
    current: profile.docCount,
    limit: FREE_DOC_LIMIT,
  };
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

export async function incrementDocCount(userId: string) {
  const profile = await getUserProfile(userId);
  await db
    .update(userProfiles)
    .set({ docCount: profile.docCount + 1, updatedAt: new Date() })
    .where(eq(userProfiles.id, userId));
}

export async function decrementDocCount(userId: string) {
  const profile = await getUserProfile(userId);
  const newCount = Math.max(0, profile.docCount - 1);
  await db
    .update(userProfiles)
    .set({ docCount: newCount, updatedAt: new Date() })
    .where(eq(userProfiles.id, userId));
}

export async function getUsageStats(userId: string) {
  const profile = await getUserProfile(userId);
  const today = todayUTC();
  const usage = await db.query.dailyUsage.findFirst({
    where: and(eq(dailyUsage.userId, userId), eq(dailyUsage.date, today)),
  });

  return {
    plan: profile.plan as "free" | "pro",
    docCount: profile.docCount,
    docLimit: profile.plan === "pro" ? null : FREE_DOC_LIMIT,
    questionsToday: usage?.questionCount || 0,
    questionLimit: profile.plan === "pro" ? null : FREE_DAILY_QUESTION_LIMIT,
  };
}
