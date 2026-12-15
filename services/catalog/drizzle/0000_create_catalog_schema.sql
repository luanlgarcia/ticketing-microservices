CREATE TABLE "events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"description" varchar(5000),
	"venue" varchar(200) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	CONSTRAINT "events_status_check" CHECK ("events"."status" IN ('DRAFT', 'PUBLISHED', 'CLOSED'))
);
--> statement-breakpoint
CREATE TABLE "lots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"price_cents" integer NOT NULL,
	"total_quantity" integer NOT NULL,
	"reserved" integer DEFAULT 0 NOT NULL,
	"sold" integer DEFAULT 0 NOT NULL,
	"sales_starts_at" timestamp with time zone NOT NULL,
	"sales_ends_at" timestamp with time zone NOT NULL,
	CONSTRAINT "lots_price_cents_check" CHECK ("lots"."price_cents" > 0),
	CONSTRAINT "lots_total_quantity_check" CHECK ("lots"."total_quantity" > 0),
	CONSTRAINT "lots_reserved_check" CHECK ("lots"."reserved" >= 0),
	CONSTRAINT "lots_sold_check" CHECK ("lots"."sold" >= 0),
	CONSTRAINT "lots_sales_window_check" CHECK ("lots"."sales_starts_at" < "lots"."sales_ends_at"),
	CONSTRAINT "lots_stock_invariant" CHECK ("lots"."reserved" + "lots"."sold" <= "lots"."total_quantity")
);
--> statement-breakpoint
ALTER TABLE "lots" ADD CONSTRAINT "lots_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_status_starts_at_id_idx" ON "events" USING btree ("status","starts_at","id");--> statement-breakpoint
CREATE INDEX "events_starts_at_id_idx" ON "events" USING btree ("starts_at","id");--> statement-breakpoint
CREATE INDEX "lots_event_id_idx" ON "lots" USING btree ("event_id","id");