ALTER TABLE "workouts" ADD COLUMN "date" date;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "distance_m" integer;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "effort" text;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "counted" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "consent_at" timestamp with time zone;