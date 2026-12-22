-- Manage video search objects with the schema in production V2.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
ALTER TABLE "Video" ADD COLUMN IF NOT EXISTS "searchVector" tsvector;

CREATE OR REPLACE FUNCTION video_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" :=
    setweight(to_tsvector('simple', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(NEW."channelName", '')), 'B') ||
    setweight(to_tsvector('english', coalesce(left(regexp_replace(coalesce(NEW.description, ''), '<!--.*?-->', ' ', 'gs'), 1000), '')), 'C');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'video_search_vector_trg' AND tgrelid = '"Video"'::regclass
  ) THEN
    CREATE TRIGGER video_search_vector_trg
    BEFORE INSERT OR UPDATE OF title, "channelName", description ON "Video"
    FOR EACH ROW EXECUTE FUNCTION video_search_vector_update();
  END IF;
END $$;

UPDATE "Video"
SET "searchVector" =
  setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
  setweight(to_tsvector('simple', coalesce("channelName", '')), 'B') ||
  setweight(to_tsvector('english', coalesce(left(regexp_replace(coalesce(description, ''), '<!--.*?-->', ' ', 'gs'), 1000), '')), 'C')
WHERE "searchVector" IS NULL;

CREATE INDEX IF NOT EXISTS "Video_searchVector_idx" ON "Video" USING GIN ("searchVector");
CREATE INDEX IF NOT EXISTS "Video_title_trgm_idx" ON "Video" USING GIN ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Video_channelName_trgm_idx" ON "Video" USING GIN ("channelName" gin_trgm_ops);
