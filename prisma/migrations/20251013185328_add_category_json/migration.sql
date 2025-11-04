/*
  Warnings:

  - You are about to drop the column `categoryName` on the `Listing` table. All the data in the column will be lost.

*/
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
INSERT INTO "new_Listing" ("auctionReservePrice", "auctionStartPrice", "category", "compareAtPrice", "condition", "createdAt", "currency", "endDate", "freeShipping", "id", "inventoryId", "itemSpecifics", "listingDescription", "listingName", "localPickupOnly", "price", "publishDate", "quantityAvailable", "shippingCost", "shippingHeight", "shippingLength", "shippingProfileId", "shippingService", "shippingWeight", "shippingWidth", "sku", "status", "tags", "updatedAt") SELECT "auctionReservePrice", "auctionStartPrice", "category", "compareAtPrice", "condition", "createdAt", "currency", "endDate", "freeShipping", "id", "inventoryId", "itemSpecifics", "listingDescription", "listingName", "localPickupOnly", "price", "publishDate", "quantityAvailable", "shippingCost", "shippingHeight", "shippingLength", "shippingProfileId", "shippingService", "shippingWeight", "shippingWidth", "sku", "status", "tags", "updatedAt" FROM "Listing";
DROP TABLE "Listing";
ALTER TABLE "new_Listing" RENAME TO "Listing";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
