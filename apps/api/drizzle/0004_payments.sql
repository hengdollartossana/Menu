ALTER TABLE "orders" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paid_actor" "actor_type";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "paid_by" text;--> statement-breakpoint
UPDATE "orders" o SET "paid_at" = e."at", "paid_actor" = e."actor", "paid_by" = e."actor_name"
FROM "order_events" e WHERE e."order_id" = o."id" AND e."status" = 'COMPLETED' AND o."status" = 'COMPLETED';
