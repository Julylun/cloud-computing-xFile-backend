CREATE TYPE "link_analytics_event_type" AS ENUM ('view', 'download');

CREATE TABLE "link_analytics_events" (
    "id" SERIAL NOT NULL,
    "link_id" INTEGER NOT NULL,
    "event_type" "link_analytics_event_type" NOT NULL,
    "visitor_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "link_analytics_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "link_analytics_events_link_id_created_at_idx"
    ON "link_analytics_events"("link_id", "created_at");

CREATE INDEX "link_analytics_events_link_id_event_type_created_at_idx"
    ON "link_analytics_events"("link_id", "event_type", "created_at");

CREATE INDEX "link_analytics_events_link_id_visitor_hash_idx"
    ON "link_analytics_events"("link_id", "visitor_hash");

ALTER TABLE "link_analytics_events"
    ADD CONSTRAINT "link_analytics_events_link_id_fkey"
    FOREIGN KEY ("link_id") REFERENCES "links"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
