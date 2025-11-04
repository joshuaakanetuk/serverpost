const cron = require('node-cron');
const EbayListingService = require('./ebayListing');

class ListingScheduler {
  constructor(prisma) {
    this.prisma = prisma;
    this.job = null;
    this.ebayService = new EbayListingService(prisma);
  }

  // Start the scheduler - checks every minute for listings to publish
  start() {
    console.log('📅 Starting listing scheduler...');

    // Run every minute
    this.job = cron.schedule('* * * * *', async () => {
      try {
        await this.processScheduledListings();
        await this.processEndingListings();
      } catch (error) {
        console.error('❌ Scheduler error:', error);
      }
    });

    console.log('✅ Listing scheduler started (checks every minute)');
  }

  // Stop the scheduler
  stop() {
    if (this.job) {
      this.job.stop();
      console.log('🛑 Listing scheduler stopped');
    }
  }

  // Process all listings that are scheduled to be published
  async processScheduledListings() {
    const now = new Date();

    // Find all draft listings with publishDate <= now
    const scheduledListings = await this.prisma.listing.findMany({
      where: {
        status: 'draft',
        publishDate: {
          lte: now,
          not: null,
        },
      },
      include: {
        inventory: true,
        marketplaceListings: true,
      },
    });

    if (scheduledListings.length > 0) {
      console.log(`📤 Processing ${scheduledListings.length} scheduled listing(s)...`);
    }

    for (const listing of scheduledListings) {
      try {
        await this.publishListing(listing);
      } catch (error) {
        console.error(`❌ Failed to publish listing ${listing.id}:`, error.message);

        // Update listing status to error
        await this.prisma.listing.update({
          where: { id: listing.id },
          data: { status: 'error' },
        });
      }
    }
  }

  // Publish a single listing
  async publishListing(listing) {
    console.log(`📢 Publishing listing: ${listing.listingName} (${listing.id})`);

    // Update listing status to active
    await this.prisma.listing.update({
      where: { id: listing.id },
      data: { status: 'active' },
    });

    // Publish to each marketplace
    if (listing.marketplaceListings && listing.marketplaceListings.length > 0) {
      for (const mp of listing.marketplaceListings) {
        try {
          if (mp.marketplace === 'ebay') {
            // Publish to eBay
            console.log(`📤 Publishing to eBay...`);
            await this.ebayService.publishToEbay(listing);
          } else {
            // For other marketplaces, just mark as active for now
            await this.prisma.marketplaceListing.update({
              where: { id: mp.id },
              data: {
                marketplaceStatus: 'active',
                listedAt: new Date(),
              },
            });
            console.log(`✅ Marked ${mp.marketplace} listing as active (API not yet implemented)`);
          }
        } catch (error) {
          console.error(`❌ Failed to publish to ${mp.marketplace}:`, error.message);

          // Update marketplace listing with error
          await this.prisma.marketplaceListing.update({
            where: { id: mp.id },
            data: {
              marketplaceStatus: 'error',
              errorMessage: error.message,
              lastSyncedAt: new Date(),
            },
          });
        }
      }
    }

    console.log(`✅ Successfully published listing: ${listing.listingName}`);
  }

  // Process listings that should end
  async processEndingListings() {
    const now = new Date();

    // Find all active listings with endDate <= now
    const endingListings = await this.prisma.listing.findMany({
      where: {
        status: 'active',
        endDate: {
          lte: now,
          not: null,
        },
      },
    });

    if (endingListings.length > 0) {
      console.log(`🏁 Processing ${endingListings.length} ending listing(s)...`);
    }

    for (const listing of endingListings) {
      try {
        console.log(`🏁 Ending listing: ${listing.listingName} (${listing.id})`);

        await this.prisma.listing.update({
          where: { id: listing.id },
          data: { status: 'ended' },
        });

        // Update marketplace listings
        await this.prisma.marketplaceListing.updateMany({
          where: { listingId: listing.id },
          data: { marketplaceStatus: 'ended' },
        });

        console.log(`✅ Successfully ended listing: ${listing.listingName}`);
      } catch (error) {
        console.error(`❌ Failed to end listing ${listing.id}:`, error.message);
      }
    }
  }

  // Get statistics about scheduled listings
  async getScheduledListingsStats() {
    const now = new Date();

    const stats = await this.prisma.listing.groupBy({
      by: ['status'],
      where: {
        publishDate: {
          gt: now,
        },
      },
      _count: true,
    });

    return stats;
  }
}

module.exports = ListingScheduler;
