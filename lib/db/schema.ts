import type { InferSelectModel } from "drizzle-orm";
import {
  boolean,
  date,
  foreignKey,
  integer,
  json,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const user = pgTable("User", {
  id: uuid("id").primaryKey().notNull().defaultRandom(),
  email: varchar("email", { length: 64 }).notNull(),
  password: varchar("password", { length: 64 }),
  name: text("name"),
  emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"),
  isAnonymous: boolean("isAnonymous").notNull().default(false),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(),
});

export type User = InferSelectModel<typeof user>;

export const chat = pgTable("Chat", {
  id: uuid("id").primaryKey().notNull().defaultRandom(),
  createdAt: timestamp("createdAt").notNull(),
  title: text("title").notNull(),
  userId: uuid("userId")
    .notNull()
    .references(() => user.id),
  visibility: varchar("visibility", { enum: ["public", "private"] })
    .notNull()
    .default("private"),
  // Knowledge base this chat is locked to (null = no KB / general chat).
  kbId: uuid("kb_id"),
});

export type Chat = InferSelectModel<typeof chat>;

export const message = pgTable("Message_v2", {
  id: uuid("id").primaryKey().notNull().defaultRandom(),
  chatId: uuid("chatId")
    .notNull()
    .references(() => chat.id),
  role: varchar("role").notNull(),
  parts: json("parts").notNull(),
  attachments: json("attachments").notNull(),
  createdAt: timestamp("createdAt").notNull(),
});

export type DBMessage = InferSelectModel<typeof message>;

export const vote = pgTable(
  "Vote_v2",
  {
    chatId: uuid("chatId")
      .notNull()
      .references(() => chat.id),
    messageId: uuid("messageId")
      .notNull()
      .references(() => message.id),
    isUpvoted: boolean("isUpvoted").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.chatId, table.messageId] }),
  })
);

export type Vote = InferSelectModel<typeof vote>;

export const document = pgTable(
  "Document",
  {
    id: uuid("id").notNull().defaultRandom(),
    createdAt: timestamp("createdAt").notNull(),
    title: text("title").notNull(),
    content: text("content"),
    kind: varchar("text", { enum: ["text", "code", "image", "sheet"] })
      .notNull()
      .default("text"),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.id, table.createdAt] }),
  })
);

export type Document = InferSelectModel<typeof document>;

export const suggestion = pgTable(
  "Suggestion",
  {
    id: uuid("id").notNull().defaultRandom(),
    documentId: uuid("documentId").notNull(),
    documentCreatedAt: timestamp("documentCreatedAt").notNull(),
    originalText: text("originalText").notNull(),
    suggestedText: text("suggestedText").notNull(),
    description: text("description"),
    isResolved: boolean("isResolved").notNull().default(false),
    userId: uuid("userId")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("createdAt").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.id] }),
    documentRef: foreignKey({
      columns: [table.documentId, table.documentCreatedAt],
      foreignColumns: [document.id, document.createdAt],
    }),
  })
);

export type Suggestion = InferSelectModel<typeof suggestion>;

export const stream = pgTable(
  "Stream",
  {
    id: uuid("id").notNull().defaultRandom(),
    chatId: uuid("chatId").notNull(),
    createdAt: timestamp("createdAt").notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.id] }),
    chatRef: foreignKey({
      columns: [table.chatId],
      foreignColumns: [chat.id],
    }),
  })
);

export type Stream = InferSelectModel<typeof stream>;

// ---------------------------------------------------------------------------
// SaaS / RAG multi-tenant tables
// ---------------------------------------------------------------------------

// Extended user profile — one row per Auth.js user.
export const userProfiles = pgTable("user_profiles", {
  id: text("id").primaryKey(), // same as Auth.js user ID
  email: text("email").notNull(),
  plan: text("plan").notNull().default("free"), // 'free' | 'pro'
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  docCount: integer("doc_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type UserProfile = InferSelectModel<typeof userProfiles>;

// A named knowledge base owned by a user. Each KB is an isolated Pinecone
// namespace (`userId::kbId`) and holds its own documents.
export const knowledgeBases = pgTable("knowledge_bases", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(), // FK → userProfiles.id
  name: text("name").notNull(),
  docCount: integer("doc_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export type KnowledgeBase = InferSelectModel<typeof knowledgeBases>;

// Every document a user has uploaded, scoped to a knowledge base.
export const documents = pgTable("documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(), // FK → userProfiles.id
  kbId: uuid("kb_id").notNull(), // FK → knowledgeBases.id
  filename: text("filename").notNull(),
  fileType: text("file_type").notNull(),
  fileSizeBytes: integer("file_size_bytes").default(0),
  chunkCount: integer("chunk_count").default(0),
  status: text("status").notNull().default("processing"), // 'processing' | 'ready' | 'error'
  errorMessage: text("error_message"),
  uploadedAt: timestamp("uploaded_at").defaultNow(),
});

export type UserDocument = InferSelectModel<typeof documents>;

// Daily question counter per user — resets each UTC day.
export const dailyUsage = pgTable("daily_usage", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(),
  date: date("date").notNull(), // 'YYYY-MM-DD' UTC
  questionCount: integer("question_count").notNull().default(0),
});

export type DailyUsage = InferSelectModel<typeof dailyUsage>;

// ---------------------------------------------------------------------------
// MCQ quizzes — generated from a knowledge base, taken by the user
// ---------------------------------------------------------------------------

// One generated quiz (a test the user can take). Score is filled in on submit.
export const quizzes = pgTable("quizzes", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull(),
  kbId: uuid("kb_id").notNull(),
  kbName: text("kb_name").notNull(), // denormalized for easy display in history
  title: text("title").notNull(),
  difficulty: text("difficulty").notNull().default("medium"), // 'low' | 'medium' | 'high'
  context: text("context"), // optional user-supplied focus/purpose
  numQuestions: integer("num_questions").notNull(),
  score: integer("score"), // null until submitted; number correct
  status: text("status").notNull().default("ready"), // 'ready' | 'completed'
  createdAt: timestamp("created_at").defaultNow(),
  completedAt: timestamp("completed_at"),
});

export type Quiz = InferSelectModel<typeof quizzes>;

// One MCQ question belonging to a quiz. Options are stored as JSON string[].
export const quizQuestions = pgTable("quiz_questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  quizId: uuid("quiz_id").notNull(), // FK → quizzes.id
  position: integer("position").notNull(), // 0-based order within the quiz
  question: text("question").notNull(),
  options: json("options").notNull(), // string[] (4 options)
  correctIndex: integer("correct_index").notNull(),
  explanation: text("explanation"),
  userAnswerIndex: integer("user_answer_index"), // null until answered
});

export type QuizQuestion = InferSelectModel<typeof quizQuestions>;
