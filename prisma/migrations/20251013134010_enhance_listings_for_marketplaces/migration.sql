/*
  Warnings:

  - You are about to drop the column `buyItNowPrice` on the `Listing` table. All the data in the column will be lost.
  - Added the required column `price` to the `Listing` table without a default value. This is not possible if the table is not empty.

*/
-- CreateTable
CREATE TABLE "MarketplaceListing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "listingId" TEXT NOT NULL,
    "marketplace" TEXT NOT NULL,
    "marketplaceListingId" TEXT,
    "marketplaceUrl" TEXT,
    "marketplaceStatus" TEXT NOT NULL DEFAULT 'pending',
    "marketplaceData" TEXT,
    "price" REAL,
    "listedAt" DATETIME,
    "lastSyncedAt" DATETIME,
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "MarketplaceListing_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Listing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "inventoryId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "listingName" TEXT NOT NULL,
    "listingDescription" TEXT,
    "condition" TEXT,
    "sku" TEXT,
    "tags" TEXT,
    "price" REAL NOT NULL,
    "compareAtPrice" REAL,
    "auctionStartPrice" REAL,
    "auctionReservePrice" REAL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "quantityAvailable" INTEGER NOT NULL DEFAULT 1,
    "category" TEXT,
    "categoryName" TEXT,
    "itemSpecifics" TEXT,
    "shippingWeight" REAL,
    "shippingLength" REAL,
    "shippingWidth" REAL,
    "shippingHeight" REAL,
    "shippingProfileId" TEXT,
    "shippingService" TEXT,
    "shippingCost" REAL,
    "freeShipping" BOOLEAN NOT NULL DEFAULT false,
    "localPickupOnly" BOOLEAN NOT NULL DEFAULT false,
    "publishDate" DATETIME,
    "endDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Listing_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Listing" ("auctionStartPrice", "condition", "createdAt", "id", "inventoryId", "listingDescription", "listingName", "publishDate", "status", "updatedAt") SELECT "auctionStartPrice", "condition", "createdAt", "id", "inventoryId", "listingDescription", "listingName", "publishDate", "status", "updatedAt" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceListing_listingId_marketplace_key" ON "MarketplaceListing"("listingId", "marketplace");
