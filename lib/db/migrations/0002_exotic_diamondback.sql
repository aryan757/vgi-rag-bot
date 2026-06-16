CREATE TABLE IF NOT EXISTS "knowledge_bases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"doc_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quiz_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quiz_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"question" text NOT NULL,
	"options" json NOT NULL,
	"correct_index" integer NOT NULL,
	"explanation" text,
	"user_answer_index" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"kb_id" uuid NOT NULL,
	"kb_name" text NOT NULL,
	"title" text NOT NULL,
	"difficulty" text DEFAULT 'medium' NOT NULL,
	"context" text,
	"num_questions" integer NOT NULL,
	"score" integer,
	"status" text DEFAULT 'ready' NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"completed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "Chat" ADD COLUMN "kb_id" uuid;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "kb_id" uuid NOT NULL;