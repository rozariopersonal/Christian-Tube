CREATE TABLE IF NOT EXISTS "ProductionCatalogMirrorState" (
    "id" TEXT NOT NULL,
    "watermark" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ProductionCatalogMirrorState_pkey" PRIMARY KEY ("id")
);
