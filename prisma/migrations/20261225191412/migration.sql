-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('MAP_IMAGE', 'TEXTURE', 'CHARACTER_SKIN', 'SOUND', 'MODEL', 'VFX', 'VIDEO', 'OTHER');

-- CreateEnum
CREATE TYPE "ScreenPresetKind" AS ENUM ('LOADING', 'TRANSITION');

-- CreateEnum
CREATE TYPE "AssetVisibility" AS ENUM ('PRIVATE', 'UNLISTED', 'PUBLIC');

-- AlterTable
ALTER TABLE "GameMap" ADD COLUMN     "coverAssetId" TEXT;

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "kind" "AssetKind" NOT NULL,
    "visibility" "AssetVisibility" NOT NULL DEFAULT 'UNLISTED',
    "name" TEXT NOT NULL,
    "description" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "storageProvider" TEXT NOT NULL DEFAULT 's3',
    "bucket" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "publicUrl" TEXT,
    "checksumSha256" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prefab" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'general',
    "ownerId" TEXT,
    "currentVersionId" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prefab_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PrefabVersion" (
    "id" TEXT NOT NULL,
    "prefabId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PrefabVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScreenPreset" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "kind" "ScreenPresetKind" NOT NULL,
    "ownerId" TEXT,
    "currentVersionId" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScreenPreset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScreenPresetVersion" (
    "id" TEXT NOT NULL,
    "presetId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScreenPresetVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmoteLibraryItem" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmoteLibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Asset_objectKey_key" ON "Asset"("objectKey");

-- CreateIndex
CREATE INDEX "Asset_ownerId_idx" ON "Asset"("ownerId");

-- CreateIndex
CREATE INDEX "Asset_kind_idx" ON "Asset"("kind");

-- CreateIndex
CREATE INDEX "Asset_visibility_idx" ON "Asset"("visibility");

-- CreateIndex
CREATE INDEX "Asset_createdAt_idx" ON "Asset"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Prefab_slug_key" ON "Prefab"("slug");

-- CreateIndex
CREATE INDEX "Prefab_ownerId_idx" ON "Prefab"("ownerId");

-- CreateIndex
CREATE INDEX "Prefab_category_idx" ON "Prefab"("category");

-- CreateIndex
CREATE INDEX "Prefab_isPublished_idx" ON "Prefab"("isPublished");

-- CreateIndex
CREATE INDEX "PrefabVersion_prefabId_idx" ON "PrefabVersion"("prefabId");

-- CreateIndex
CREATE UNIQUE INDEX "PrefabVersion_prefabId_version_key" ON "PrefabVersion"("prefabId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ScreenPreset_slug_key" ON "ScreenPreset"("slug");

-- CreateIndex
CREATE INDEX "ScreenPreset_ownerId_idx" ON "ScreenPreset"("ownerId");

-- CreateIndex
CREATE INDEX "ScreenPreset_kind_idx" ON "ScreenPreset"("kind");

-- CreateIndex
CREATE INDEX "ScreenPreset_isPublished_idx" ON "ScreenPreset"("isPublished");

-- CreateIndex
CREATE INDEX "ScreenPresetVersion_presetId_idx" ON "ScreenPresetVersion"("presetId");

-- CreateIndex
CREATE UNIQUE INDEX "ScreenPresetVersion_presetId_version_key" ON "ScreenPresetVersion"("presetId", "version");

-- CreateIndex
CREATE INDEX "EmoteLibraryItem_ownerId_idx" ON "EmoteLibraryItem"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "EmoteLibraryItem_ownerId_name_key" ON "EmoteLibraryItem"("ownerId", "name");

-- CreateIndex
CREATE INDEX "GameMap_coverAssetId_idx" ON "GameMap"("coverAssetId");

-- AddForeignKey
ALTER TABLE "GameMap" ADD CONSTRAINT "GameMap_coverAssetId_fkey" FOREIGN KEY ("coverAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prefab" ADD CONSTRAINT "Prefab_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PrefabVersion" ADD CONSTRAINT "PrefabVersion_prefabId_fkey" FOREIGN KEY ("prefabId") REFERENCES "Prefab"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreenPreset" ADD CONSTRAINT "ScreenPreset_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScreenPresetVersion" ADD CONSTRAINT "ScreenPresetVersion_presetId_fkey" FOREIGN KEY ("presetId") REFERENCES "ScreenPreset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmoteLibraryItem" ADD CONSTRAINT "EmoteLibraryItem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
