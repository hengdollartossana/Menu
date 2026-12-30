ALTER TABLE "order_items" ADD COLUMN "sugar" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "sugar_levels" integer[] DEFAULT '{}'::integer[] NOT NULL;