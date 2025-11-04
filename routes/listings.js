const express = require('express');
const router = express.Router();

module.exports = (prisma) => {
  // Get all listings
  router.get('/', async (req, res) => {
    try {
      const listings = await prisma.listing.findMany({
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        },
        orderBy: {
          createdAt: 'desc'
        }
      });
      res.json(listings);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch listings', message: error.message });
    }
  });

  // Get a single listing
  router.get('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const listing = await prisma.listing.findUnique({
        where: { id },
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        }
      });

      if (!listing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      res.json(listing);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch listing', message: error.message });
    }
  });

  // Create a new listing
  router.post('/', async (req, res) => {
    try {
      const {
        inventoryId,
        listingName,
        listingDescription,
        condition,
        sku,
        tags,
        price,
        compareAtPrice,
        auctionStartPrice,
        auctionReservePrice,
        currency,
        quantityAvailable,
        category,
        itemSpecifics,
        shippingWeight,
        shippingLength,
        shippingWidth,
        shippingHeight,
        shippingProfileId,
        shippingService,
        shippingCost,
        freeShipping,
        localPickupOnly,
        marketplaces, // Array of marketplace strings or objects
        status,
        publishDate,
        endDate
      } = req.body;

      // Validate required fields
      if (!inventoryId || !listingName || price === undefined) {
        return res.status(400).json({
          error: 'Missing required fields',
          required: ['inventoryId', 'listingName', 'price']
        });
      }

      // Verify inventory item exists
      const inventory = await prisma.inventory.findUnique({ where: { id: inventoryId } });
      if (!inventory) {
        return res.status(404).json({ error: 'Inventory item not found' });
      }

      // Parse itemSpecifics if it's an object (convert to JSON string)
      let itemSpecificsStr = itemSpecifics;
      if (itemSpecifics && typeof itemSpecifics === 'object') {
        itemSpecificsStr = JSON.stringify(itemSpecifics);
      }

      // Create listing
      const listing = await prisma.listing.create({
        data: {
          inventoryId,
          listingName,
          listingDescription: listingDescription || null,
          condition: condition || null,
          sku: sku || null,
          tags: tags || null,
          price: Number(price),
          compareAtPrice: compareAtPrice ? Number(compareAtPrice) : null,
          auctionStartPrice: auctionStartPrice ? Number(auctionStartPrice) : null,
          auctionReservePrice: auctionReservePrice ? Number(auctionReservePrice) : null,
          currency: currency || 'USD',
          quantityAvailable: quantityAvailable ? Number(quantityAvailable) : 1,
          category: category || null,
          itemSpecifics: itemSpecificsStr || null,
          shippingWeight: shippingWeight ? Number(shippingWeight) : null,
          shippingLength: shippingLength ? Number(shippingLength) : null,
          shippingWidth: shippingWidth ? Number(shippingWidth) : null,
          shippingHeight: shippingHeight ? Number(shippingHeight) : null,
          shippingProfileId: shippingProfileId || null,
          shippingService: shippingService || null,
          shippingCost: shippingCost ? Number(shippingCost) : null,
          freeShipping: freeShipping || false,
          localPickupOnly: localPickupOnly || false,
          status: status || 'draft',
          publishDate: publishDate ? new Date(publishDate) : null,
          endDate: endDate ? new Date(endDate) : null
        },
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        }
      });

      // Create marketplace listings if provided
      if (marketplaces && Array.isArray(marketplaces) && marketplaces.length > 0) {
        const marketplaceData = marketplaces.map(mp => {
          if (typeof mp === 'string') {
            return {
              listingId: listing.id,
              marketplace: mp,
              marketplaceStatus: 'pending'
            };
          } else {
            return {
              listingId: listing.id,
              marketplace: mp.marketplace,
              price: mp.price ? Number(mp.price) : null,
              marketplaceStatus: mp.status || 'pending'
            };
          }
        });

        await prisma.marketplaceListing.createMany({
          data: marketplaceData
        });

        // Fetch updated listing with marketplace listings
        const updatedListing = await prisma.listing.findUnique({
          where: { id: listing.id },
          include: {
            inventory: {
              include: {
                media: true
              }
            },
            marketplaceListings: true
          }
        });

        return res.status(201).json(updatedListing);
      }

      res.status(201).json(listing);
    } catch (error) {
      res.status(500).json({ error: 'Failed to create listing', message: error.message });
    }
  });

  // Update a listing
  router.put('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const {
        listingName,
        listingDescription,
        condition,
        sku,
        tags,
        price,
        compareAtPrice,
        auctionStartPrice,
        auctionReservePrice,
        currency,
        quantityAvailable,
        category,
        itemSpecifics,
        shippingWeight,
        shippingLength,
        shippingWidth,
        shippingHeight,
        shippingProfileId,
        shippingService,
        shippingCost,
        freeShipping,
        localPickupOnly,
        marketplaces,
        status,
        publishDate,
        endDate
      } = req.body ?? {};

      // Check existence
      const existing = await prisma.listing.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      // Build update payload
      const data = {};
      if (listingName !== undefined) data.listingName = listingName;
      if (listingDescription !== undefined) data.listingDescription = listingDescription || null;
      if (condition !== undefined) data.condition = condition || null;
      if (sku !== undefined) data.sku = sku || null;
      if (tags !== undefined) data.tags = tags || null;
      if (currency !== undefined) data.currency = currency;
      if (category !== undefined) data.category = category || null;
      if (shippingProfileId !== undefined) data.shippingProfileId = shippingProfileId || null;
      if (shippingService !== undefined) data.shippingService = shippingService || null;
      if (freeShipping !== undefined) data.freeShipping = freeShipping;
      if (localPickupOnly !== undefined) data.localPickupOnly = localPickupOnly;
      if (status !== undefined) data.status = status;
      if (publishDate !== undefined) data.publishDate = publishDate ? new Date(publishDate) : null;
      if (endDate !== undefined) data.endDate = endDate ? new Date(endDate) : null;

      // Handle itemSpecifics
      if (itemSpecifics !== undefined) {
        if (itemSpecifics && typeof itemSpecifics === 'object') {
          data.itemSpecifics = JSON.stringify(itemSpecifics);
        } else {
          data.itemSpecifics = itemSpecifics;
        }
      }

      // Handle numeric fields
      const numericFields = [
        'price', 'compareAtPrice', 'auctionStartPrice', 'auctionReservePrice',
        'quantityAvailable', 'shippingWeight', 'shippingLength', 'shippingWidth',
        'shippingHeight', 'shippingCost'
      ];

      for (const field of numericFields) {
        if (req.body[field] !== undefined) {
          const value = Number(req.body[field]);
          if (!Number.isFinite(value)) {
            return res.status(400).json({ error: `Invalid ${field}` });
          }
          data[field] = value;
        }
      }

      const updated = await prisma.listing.update({
        where: { id },
        data,
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        }
      });

      // Handle marketplace listings updates if provided
      if (marketplaces !== undefined && Array.isArray(marketplaces)) {
        // Get existing marketplace listings
        const existingMarketplaces = await prisma.marketplaceListing.findMany({
          where: { listingId: id }
        });

        const existingMarketplaceNames = existingMarketplaces.map(mp => mp.marketplace);
        const newMarketplaceNames = marketplaces.map(mp => typeof mp === 'string' ? mp : mp.marketplace);

        // Remove marketplaces that are no longer in the list
        const marketplacesToRemove = existingMarketplaceNames.filter(name => !newMarketplaceNames.includes(name));
        if (marketplacesToRemove.length > 0) {
          await prisma.marketplaceListing.deleteMany({
            where: {
              listingId: id,
              marketplace: { in: marketplacesToRemove }
            }
          });
        }

        // Add or update marketplaces
        for (const mp of marketplaces) {
          const marketplace = typeof mp === 'string' ? mp : mp.marketplace;
          const price = typeof mp === 'object' && mp.price ? Number(mp.price) : null;
          const mpStatus = typeof mp === 'object' && mp.status ? mp.status : 'pending';

          await prisma.marketplaceListing.upsert({
            where: {
              listingId_marketplace: {
                listingId: id,
                marketplace
              }
            },
            update: {
              price: price || undefined,
              marketplaceStatus: mpStatus
            },
            create: {
              listingId: id,
              marketplace,
              price,
              marketplaceStatus: mpStatus
            }
          });
        }

        // Fetch updated listing with new marketplace listings
        const finalUpdated = await prisma.listing.findUnique({
          where: { id },
          include: {
            inventory: {
              include: {
                media: true
              }
            },
            marketplaceListings: true
          }
        });

        return res.json(finalUpdated);
      }

      return res.json(updated);
    } catch (error) {
      return res.status(500).json({ error: 'Failed to update listing', message: error.message });
    }
  });

  // Delete a listing
  router.delete('/:id', async (req, res) => {
    try {
      const { id } = req.params;

      const existing = await prisma.listing.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      await prisma.listing.delete({ where: { id } });

      res.status(200).json({ success: true, id });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete listing', message: error.message });
    }
  });

  // Add/update marketplace listing
  router.post('/:id/marketplaces', async (req, res) => {
    try {
      const { id } = req.params;
      const { marketplace, price, status, marketplaceData } = req.body;

      if (!marketplace) {
        return res.status(400).json({ error: 'marketplace is required' });
      }

      const listing = await prisma.listing.findUnique({ where: { id } });
      if (!listing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      // Upsert marketplace listing
      const marketplaceListing = await prisma.marketplaceListing.upsert({
        where: {
          listingId_marketplace: {
            listingId: id,
            marketplace
          }
        },
        update: {
          price: price ? Number(price) : null,
          marketplaceStatus: status || undefined,
          marketplaceData: marketplaceData ? JSON.stringify(marketplaceData) : undefined
        },
        create: {
          listingId: id,
          marketplace,
          price: price ? Number(price) : null,
          marketplaceStatus: status || 'pending',
          marketplaceData: marketplaceData ? JSON.stringify(marketplaceData) : null
        }
      });

      res.json(marketplaceListing);
    } catch (error) {
      res.status(500).json({ error: 'Failed to add marketplace listing', message: error.message });
    }
  });

  // Remove marketplace listing
  router.delete('/:id/marketplaces/:marketplace', async (req, res) => {
    try {
      const { id, marketplace } = req.params;

      const marketplaceListing = await prisma.marketplaceListing.findUnique({
        where: {
          listingId_marketplace: {
            listingId: id,
            marketplace
          }
        }
      });

      if (!marketplaceListing) {
        return res.status(404).json({ error: 'Marketplace listing not found' });
      }

      await prisma.marketplaceListing.delete({
        where: {
          listingId_marketplace: {
            listingId: id,
            marketplace
          }
        }
      });

      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: 'Failed to remove marketplace listing', message: error.message });
    }
  });

  // Get scheduled listings
  router.get('/scheduled/upcoming', async (req, res) => {
    try {
      const now = new Date();

      const scheduledListings = await prisma.listing.findMany({
        where: {
          status: 'draft',
          publishDate: {
            gt: now,
            not: null,
          },
        },
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        },
        orderBy: {
          publishDate: 'asc'
        }
      });

      res.json(scheduledListings);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch scheduled listings', message: error.message });
    }
  });

  // Cancel scheduled listing (remove publishDate, keep as draft)
  router.post('/:id/cancel-schedule', async (req, res) => {
    try {
      const { id } = req.params;

      const listing = await prisma.listing.findUnique({ where: { id } });
      if (!listing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      // Remove publishDate and ensure status is draft
      const updated = await prisma.listing.update({
        where: { id },
        data: {
          publishDate: null,
          status: 'draft',
        },
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        }
      });

      res.json(updated);
    } catch (error) {
      res.status(500).json({ error: 'Failed to cancel schedule', message: error.message });
    }
  });

  // Publish listing immediately (bypass schedule)
  router.post('/:id/publish-now', async (req, res) => {
    try {
      const { id } = req.params;

      const listing = await prisma.listing.findUnique({
        where: { id },
        include: {
          marketplaceListings: true,
          inventory: {
            include: {
              media: true
            }
          }
        }
      });

      if (!listing) {
        return res.status(404).json({ error: 'Listing not found' });
      }

      // Update listing to active
      await prisma.listing.update({
        where: { id },
        data: {
          status: 'active',
          publishDate: new Date(),
        },
      });

      // Import and use the listing scheduler to publish
      const ListingScheduler = require('../services/scheduler');
      const scheduler = new ListingScheduler(prisma);

      // Publish to marketplaces
      await scheduler.publishListing(listing);

      // Fetch updated listing
      const updated = await prisma.listing.findUnique({
        where: { id },
        include: {
          inventory: {
            include: {
              media: true
            }
          },
          marketplaceListings: true
        }
      });

      res.json(updated);
    } catch (error) {
      console.error('Publish now error:', error);
      res.status(500).json({ error: 'Failed to publish listing', message: error.message });
    }
  });

  return router;
};
