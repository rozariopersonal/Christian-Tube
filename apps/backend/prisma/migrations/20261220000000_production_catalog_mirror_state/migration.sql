CREATE TABLE IF NOT EXISTS "ProductionCatalogMirrorState" (
    "id" TEXT NOT NULL,
    "watermark" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "ProductionCatalogMirrorState_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionCatalogMirrorTrack" (
    "id" TEXT NOT NULL,
    "sourceUpdatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductionCatalogMirrorTrack_pkey" PRIMARY KEY ("id")
);
