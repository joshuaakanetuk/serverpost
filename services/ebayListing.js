const axios = require('axios');

/**
 * eBay Listing Service
 * Handles creating and publishing listings to eBay using the Inventory API
 */
class EbayListingService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  /**
   * Get business policies (fulfillment, payment, return)
   */
  async getBusinessPolicies(accessToken) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    try {
      const [fulfillmentResponse, paymentResponse, returnResponse] = await Promise.all([
        axios.get(`${EBAY_ENV}/sell/account/v1/fulfillment_policy`, {
          params: { marketplace_id: 'EBAY_US' },
          headers: { 'Authorization': `Bearer ${accessToken}` },
        }),
        axios.get(`${EBAY_ENV}/sell/account/v1/payment_policy`, {
          params: { marketplace_id: 'EBAY_US' },
          headers: { 'Authorization': `Bearer ${accessToken}` },
        }),
        axios.get(`${EBAY_ENV}/sell/account/v1/return_policy`, {
          params: { marketplace_id: 'EBAY_US' },
          headers: { 'Authorization': `Bearer ${accessToken}` },
        }),
      ]);

      const fulfillmentPolicies = fulfillmentResponse.data.fulfillmentPolicies || [];
      const paymentPolicies = paymentResponse.data.paymentPolicies || [];
      const returnPolicies = returnResponse.data.returnPolicies || [];

      console.log('FULFILLMENT POLICIES', fulfillmentPolicies)

      console.log('\n📋 Available eBay Business Policies:');

      console.log('\nFulfillment Policies:');
      fulfillmentPolicies.forEach(p => {
        const hasShipping = p.shippingOptions && p.shippingOptions.length > 0;
        const status = hasShipping ? '✅' : '❌ NO SHIPPING OPTIONS';
        console.log(`  ${status} ${p.name} (ID: ${p.fulfillmentPolicyId})`);
        if (!hasShipping) {
          console.log(`     ⚠️  This policy has no shipping options configured!`);
        } else {
          console.log(`     Shipping options: ${p.shippingOptions.length}`);
          p.shippingOptions.forEach((opt, i) => {
            console.log(`       Option ${i + 1}: ${JSON.stringify(opt, null, 2)}`);
            const services = opt.shippingServices || [];
            const optionType = opt.optionType || 'FLAT_RATE';
            console.log(`       Option ${i + 1} (${optionType}): ${services.length} service(s)`);
            services.forEach(svc => {
              if (optionType === 'CALCULATED') {
                console.log(`         - ${svc.shippingCarrierCode || 'Unknown'}: ${svc.shippingServiceCode || 'Unknown service'} (CALCULATED)`);
              } else {
                console.log(`         - ${svc.shippingCarrierCode || 'Unknown'}: ${svc.shippingServiceCode || 'Unknown service'} (${svc.shippingCost?.value || '0'} ${svc.shippingCost?.currency || 'USD'})`);
              }
            });
          });
        }
      });

      console.log('\nPayment Policies:');
      paymentPolicies.forEach(p => {
        const hasPayment = p.paymentMethods && p.paymentMethods.length > 0;
        const status = hasPayment ? '✅' : '❌ NO PAYMENT METHODS';
        console.log(`  ${status} ${p.name} (ID: ${p.paymentPolicyId})`);
      });

      console.log('\nReturn Policies:');
      returnPolicies.forEach(p => {
        const hasReturn = p.returnsAccepted !== undefined;
        const status = hasReturn ? '✅' : '❌ INCOMPLETE';
        console.log(`  ${status} ${p.name} (ID: ${p.returnPolicyId})`);
      });

      // Find the first valid fulfillment policy (one with shipping options)
      const validFulfillmentPolicy = fulfillmentPolicies.find(p =>
        p.shippingOptions && p.shippingOptions.length > 0
      );

      if (!validFulfillmentPolicy && fulfillmentPolicies.length > 0) {
        console.error('\n❌ ERROR: Your fulfillment policies exist but have no shipping options configured!');
        console.error('   Please edit your fulfillment policy and add at least one shipping service.');
        console.error('   Go to: https://www.ebay.com/sh/ovw/business (or sandbox.ebay.com for sandbox)\n');
      }

      // Return the first valid policy of each type
      return {
        fulfillmentPolicyId: validFulfillmentPolicy?.fulfillmentPolicyId,
        paymentPolicyId: paymentPolicies[0]?.paymentPolicyId,
        returnPolicyId: returnPolicies[0]?.returnPolicyId,
      };
    } catch (error) {
      console.error('Failed to fetch business policies:', error.response?.data || error.message);
      return null;
    }
  }

  /**
   * Verify a specific fulfillment policy is valid
   */
  async verifyFulfillmentPolicy(policyId, accessToken) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    try {
      const response = await axios.get(
        `${EBAY_ENV}/sell/account/v1/fulfillment_policy/${policyId}`,
        {
          headers: { 'Authorization': `Bearer ${accessToken}` },
        }
      );

      const policy = response.data;
      console.log(`\n🔍 Verifying Fulfillment Policy: ${policy.name} (${policyId})`);

      if (!policy.shippingOptions || policy.shippingOptions.length === 0) {
        console.error('❌ This policy has NO shipping options!');
        return false;
      }

      console.log(`✅ Policy has ${policy.shippingOptions.length} shipping option(s)`);

      let hasValidService = false;
      policy.shippingOptions.forEach((opt, i) => {
        const services = opt.shippingServices || [];
        const optionType = opt.optionType || 'FLAT_RATE';
        console.log(`  Option ${i + 1} (${optionType}): ${services.length} service(s)`);

        services.forEach(svc => {
          // For calculated shipping, shippingCost might be null/0
          const isCalculated = optionType === 'CALCULATED';
          const hasCost = svc.shippingCost && svc.shippingCost.value !== undefined;
          const isValid = svc.shippingServiceCode && (hasCost || isCalculated);

          hasValidService = hasValidService || isValid;
          const statusIcon = isValid ? '✅' : '❌';

          if (isCalculated) {
            console.log(`    ${statusIcon} ${svc.shippingCarrierCode || '?'}: ${svc.shippingServiceCode || 'NO CODE'} - CALCULATED`);
          } else {
            console.log(`    ${statusIcon} ${svc.shippingCarrierCode || '?'}: ${svc.shippingServiceCode || 'NO CODE'} - $${svc.shippingCost?.value || 'NO COST'}`);
          }
        });
      });

      if (!hasValidService) {
        console.error('❌ No valid shipping services found in this policy!');
        return false;
      }

      console.log('✅ Policy is valid\n');
      return true;
    } catch (error) {
      console.error(`❌ Failed to fetch fulfillment policy ${policyId}:`, error.response?.data || error.message);
      return false;
    }
  }

  /**
   * Get or create a default merchant location
   */
  async getOrCreateMerchantLocation(accessToken) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    const locationKey = 'default-location';

    try {
      // Try to get existing location
      const response = await axios.get(
        `${EBAY_ENV}/sell/inventory/v1/location/${locationKey}`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );

      console.log('✅ Using existing merchant location:', locationKey);
      return locationKey;
    } catch (error) {
      if (error.response?.status === 404) {
        // Location doesn't exist, create it
        console.log('📍 Creating default merchant location...');

        const locationData = {
          location: {
            address: {
              addressLine1: process.env.EBAY_LOCATION_ADDRESS || '123 Main St',
              city: process.env.EBAY_LOCATION_CITY || 'San Jose',
              stateOrProvince: process.env.EBAY_LOCATION_STATE || 'CA',
              postalCode: process.env.EBAY_LOCATION_ZIP || '95125',
              country: process.env.EBAY_LOCATION_COUNTRY || 'US',
            },
          },
          locationInstructions: 'Default inventory location',
          name: 'Default Location',
          merchantLocationStatus: 'ENABLED',
          locationTypes: ['WAREHOUSE'],
        };

        await axios.post(
          `${EBAY_ENV}/sell/inventory/v1/location/${locationKey}`,
          locationData,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        );

        console.log('✅ Created default merchant location:', locationKey);
        return locationKey;
      }

      throw error;
    }
  }

  /**
   * Get valid eBay access token, refreshing if needed
   */
  async getAccessToken() {
    const userId = 'default_user';
    const auth = await this.prisma.ebayAuth.findUnique({
      where: { userId },
    });

    if (!auth || !auth.isActive) {
      throw new Error('eBay account not connected. Please connect your eBay account first.');
    }

    // Check if token is expired
    const expiresAt = new Date(auth.expiresAt);
    const now = new Date();

    if (expiresAt <= now) {
      // Token expired, refresh it
      return await this.refreshAccessToken(auth.refreshToken, userId);
    }

    return auth.accessToken;
  }

  /**
   * Refresh the eBay access token
   */
  async refreshAccessToken(refreshToken, userId) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    const credentials = Buffer.from(
      `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
    ).toString('base64');

    try {
      const response = await axios.post(
        `${EBAY_ENV}/identity/v1/oauth2/token`,
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const tokenData = response.data;
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

      // Update in database
      await this.prisma.ebayAuth.update({
        where: { userId },
        data: {
          accessToken: tokenData.access_token,
          expiresAt,
        },
      });

      return tokenData.access_token;
    } catch (error) {
      console.error('Failed to refresh eBay token:', error.response?.data || error.message);
      throw new Error('Failed to refresh eBay authentication. Please reconnect your eBay account.');
    }
  }

  /**
   * Create or update an inventory item on eBay
   */
  async createInventoryItem(listing, accessToken, merchantLocationKey) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    // Generate SKU if not provided
    const sku = listing.sku || `SKU-${listing.id}`;

    // Prepare product data
    const aspects = this.parseItemSpecifics(listing.itemSpecifics);
    const imageUrls = listing.inventory?.media?.map(m => m.url).filter(url => url) || [];
    const condition = this.mapConditionToEbay(listing.condition);

    console.log(`🔍 Mapping condition: "${listing.condition}" -> "${condition}"`);

    const productData = {
      availability: {
        shipToLocationAvailability: {
          quantity: listing.quantityAvailable || 1,
        },
      },
      ...(condition && { condition }),
      product: {
        title: listing.listingName,
        description: listing.listingDescription || listing.listingName,
        ...(Object.keys(aspects).length > 0 && { aspects }),
        ...(imageUrls.length > 0 && { imageUrls }),
      },
    };

    // Add merchant location key (required by eBay)
    if (merchantLocationKey) {
      productData.availability.shipToLocationAvailability.merchantLocationKey = merchantLocationKey;
    }

    console.log('📦 eBay Inventory Item Data:', JSON.stringify(productData, null, 2));

    // Add package weight and dimensions (REQUIRED for calculated shipping)
    if (listing.shippingWeight || listing.shippingLength) {
      productData.packageWeightAndSize = {};

      if (listing.shippingWeight) {
        productData.packageWeightAndSize.weight = {
          value: listing.shippingWeight,
          unit: 'OUNCE',
        };
      }

      if (listing.shippingLength && listing.shippingWidth && listing.shippingHeight) {
        productData.packageWeightAndSize.dimensions = {
          length: listing.shippingLength,
          width: listing.shippingWidth,
          height: listing.shippingHeight,
          unit: 'INCH',
        };
      }
    } else {
      console.warn('⚠️  No package dimensions/weight provided. This is required for calculated shipping!');
    }

    try {
      const response = await axios.put(
        `${EBAY_ENV}/sell/inventory/v1/inventory_item/${sku}`,
        productData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Language': 'en-US',
          },
        }
      );

      console.log(`✅ Created eBay inventory item: ${sku} (Status: ${response.status})`);

      // Verify the item was created by fetching it back
      try {
        const verifyResponse = await axios.get(
          `${EBAY_ENV}/sell/inventory/v1/inventory_item/${sku}`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
          }
        );
        console.log(`✅ Verified inventory item exists: ${sku}`);
      } catch (verifyError) {
        console.error(`⚠️  Warning: Could not verify inventory item ${sku}:`, verifyError.response?.status);
      }

      return sku;
    } catch (error) {
      console.error('Failed to create eBay inventory item:', JSON.stringify(error.response?.data, null, 2) || error.message);

      // Show detailed error parameters if available
      if (error.response?.data?.errors?.[0]?.parameters) {
        console.error('Error parameters:', error.response.data.errors[0].parameters);
      }

      throw new Error(`eBay inventory creation failed: ${error.response?.data?.errors?.[0]?.message || error.message}`);
    }
  }

  /**
   * Create or update an inventory item WITHOUT condition (for categories that don't support it)
   */
  async createInventoryItemWithoutCondition(listing, accessToken, merchantLocationKey) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    const sku = listing.sku || `SKU-${listing.id}`;
    const aspects = this.parseItemSpecifics(listing.itemSpecifics);
    const imageUrls = listing.inventory?.media?.map(m => m.url).filter(url => url) || [];

    console.log(`📦 Creating inventory item WITHOUT condition`);

    const productData = {
      availability: {
        shipToLocationAvailability: {
          quantity: listing.quantityAvailable || 1,
        },
      },
      // NO CONDITION FIELD
      product: {
        title: listing.listingName,
        description: listing.listingDescription || listing.listingName,
        ...(Object.keys(aspects).length > 0 && { aspects }),
        ...(imageUrls.length > 0 && { imageUrls }),
      },
    };

    if (merchantLocationKey) {
      productData.availability.shipToLocationAvailability.merchantLocationKey = merchantLocationKey;
    }

    if (listing.shippingWeight || listing.shippingLength) {
      productData.packageWeightAndSize = {};

      if (listing.shippingWeight) {
        productData.packageWeightAndSize.weight = {
          value: listing.shippingWeight,
          unit: 'OUNCE',
        };
      }

      if (listing.shippingLength && listing.shippingWidth && listing.shippingHeight) {
        productData.packageWeightAndSize.dimensions = {
          length: listing.shippingLength,
          width: listing.shippingWidth,
          height: listing.shippingHeight,
          unit: 'INCH',
        };
      }
    }

    try {
      await axios.put(
        `${EBAY_ENV}/sell/inventory/v1/inventory_item/${sku}`,
        productData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Language': 'en-US',
          },
        }
      );

      console.log(`✅ Recreated inventory item without condition: ${sku}`);
      return sku;
    } catch (error) {
      console.error('Failed to recreate inventory item:', error.response?.data || error.message);
      throw error;
    }
  }

  /**
   * Get existing offers for a SKU
   */
  async getOffersForSku(sku, accessToken) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    try {
      const response = await axios.get(
        `${EBAY_ENV}/sell/inventory/v1/offer`,
        {
          params: { sku },
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );

      return response.data.offers || [];
    } catch (error) {
      console.error('Failed to get offers for SKU:', error.response?.data || error.message);
      return [];
    }
  }

  /**
   * Update an existing offer
   */
  async updateOffer(offerId, listing, sku, accessToken, merchantLocationKey) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    // Parse category
    let categoryId = '1';
    if (listing.category) {
      try {
        const categoryData = typeof listing.category === 'string'
          ? JSON.parse(listing.category)
          : listing.category;
        categoryId = categoryData.id || categoryData.categoryId || listing.category;
      } catch (error) {
        categoryId = listing.category;
      }
    }

    // Get business policies from env or fetch from eBay
    let fulfillmentPolicyId = process.env.EBAY_FULFILLMENT_POLICY_ID;
    let paymentPolicyId = process.env.EBAY_PAYMENT_POLICY_ID;
    let returnPolicyId = process.env.EBAY_RETURN_POLICY_ID;

    if (!fulfillmentPolicyId) {
      console.log('⚠️  Fulfillment policy not set in .env, fetching from eBay...');
      const policies = await this.getBusinessPolicies(accessToken);

      if (policies) {
        fulfillmentPolicyId = fulfillmentPolicyId || policies.fulfillmentPolicyId;
        paymentPolicyId = paymentPolicyId || policies.paymentPolicyId;
        returnPolicyId = returnPolicyId || policies.returnPolicyId;

        if (fulfillmentPolicyId) {
          console.log('\n✅ Using policies from eBay account. Add these to your .env file:');
          console.log(`EBAY_FULFILLMENT_POLICY_ID=${fulfillmentPolicyId}`);
          if (paymentPolicyId) console.log(`EBAY_PAYMENT_POLICY_ID=${paymentPolicyId}`);
          if (returnPolicyId) console.log(`EBAY_RETURN_POLICY_ID=${returnPolicyId}\n`);
        }
      }

      if (!fulfillmentPolicyId) {
        throw new Error(
          'eBay fulfillment policy is required but not found. Please create it at: https://www.ebay.com/sh/ovw/business ' +
          '(or https://sandbox.ebay.com/sh/ovw/business for sandbox), then add the policy ID to your .env file.'
        );
      }
    }

    // Verify the fulfillment policy is valid
    // const isValid = await this.verifyFulfillmentPolicy(fulfillmentPolicyId, accessToken);
    // if (!isValid) {
    //   throw new Error(
    //     'Your fulfillment policy is invalid or has no shipping services. Please edit it at: ' +
    //     (process.env.EBAY_ENVIRONMENT === 'production'
    //       ? 'https://www.ebay.com/sh/ovw/business'
    //       : 'https://sandbox.ebay.com/sh/ovw/business')
    //   );
    // }

    const offerData = {
      availableQuantity: listing.quantityAvailable || 1,
      categoryId: categoryId,
      listingDescription: listing.listingDescription || listing.listingName,
      listingPolicies: {
        fulfillmentPolicyId: fulfillmentPolicyId,
        ...(paymentPolicyId && { paymentPolicyId }),
        ...(returnPolicyId && { returnPolicyId }),
      },
      pricingSummary: {
        price: {
          value: listing.price.toString(),
          currency: listing.currency || 'USD',
        },
      },
    };

    if (merchantLocationKey) {
      offerData.merchantLocationKey = merchantLocationKey;
    }

    console.log(`📝 Updating eBay offer ${offerId}:`, JSON.stringify(offerData, null, 2));

    try {
      await axios.put(
        `${EBAY_ENV}/sell/inventory/v1/offer/${offerId}`,
        offerData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Language': 'en-US',
          },
        }
      );

      console.log(`✅ Updated eBay offer: ${offerId}`);
      return offerId;
    } catch (error) {
      console.error('Failed to update eBay offer:', JSON.stringify(error.response?.data, null, 2) || error.message);

      if (error.response?.data?.errors?.[0]?.parameters) {
        console.error('Error parameters:', error.response.data.errors[0].parameters);
      }

      throw new Error(`eBay offer update failed: ${error.response?.data?.errors?.[0]?.message || error.message}`);
    }
  }

  /**
   * Create or update an offer for the inventory item
   */
  async createOrUpdateOffer(listing, sku, accessToken, merchantLocationKey) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    // Check if offer already exists for this SKU
    console.log(`🔍 Checking for existing offers for SKU: ${sku}`);
    const existingOffers = await this.getOffersForSku(sku, accessToken);

    if (existingOffers.length > 0) {
      const existingOffer = existingOffers[0];
      console.log(`♻️  Offer already exists for SKU ${sku}, updating offer ${existingOffer.offerId}`);
      return await this.updateOffer(existingOffer.offerId, listing, sku, accessToken, merchantLocationKey);
    }

    console.log(`✅ No existing offers found, creating new offer for SKU: ${sku}`);

    // Get business policies from env or fetch from eBay
    let fulfillmentPolicyId = process.env.EBAY_FULFILLMENT_POLICY_ID;
    let paymentPolicyId = process.env.EBAY_PAYMENT_POLICY_ID;
    let returnPolicyId = process.env.EBAY_RETURN_POLICY_ID;

    if (!fulfillmentPolicyId) {
      console.log('⚠️  Fulfillment policy not set in .env, fetching from eBay...');
      const policies = await this.getBusinessPolicies(accessToken);

      if (policies) {
        fulfillmentPolicyId = fulfillmentPolicyId || policies.fulfillmentPolicyId;
        paymentPolicyId = paymentPolicyId || policies.paymentPolicyId;
        returnPolicyId = returnPolicyId || policies.returnPolicyId;

        if (fulfillmentPolicyId) {
          console.log('\n✅ Using policies from eBay account. Add these to your .env file:');
          console.log(`EBAY_FULFILLMENT_POLICY_ID=${fulfillmentPolicyId}`);
          if (paymentPolicyId) console.log(`EBAY_PAYMENT_POLICY_ID=${paymentPolicyId}`);
          if (returnPolicyId) console.log(`EBAY_RETURN_POLICY_ID=${returnPolicyId}\n`);
        }
      }

      if (!fulfillmentPolicyId) {
        throw new Error(
          'eBay fulfillment policy is required but not found. Please create it at: https://www.ebay.com/sh/ovw/business ' +
          '(or https://sandbox.ebay.com/sh/ovw/business for sandbox), then add the policy ID to your .env file.'
        );
      }
    }

    // Verify the fulfillment policy is valid
    // const isValid = await this.verifyFulfillmentPolicy(fulfillmentPolicyId, accessToken);
    // if (!isValid) {
    //   throw new Error(
    //     'Your fulfillment policy is invalid or has no shipping services. Please edit it at: ' +
    //     (process.env.EBAY_ENVIRONMENT === 'production'
    //       ? 'https://www.ebay.com/sh/ovw/business'
    //       : 'https://sandbox.ebay.com/sh/ovw/business')
    //   );
    // }

    // Create new offer
    console.log(`📝 Creating offer for SKU: ${sku}`);

    // Parse category - it might be a JSON string with {id, name, path}
    let categoryId = '1'; // Default to "Everything Else"
    let categoryName = 'Everything Else';

    if (listing.category) {
      try {
        const categoryData = typeof listing.category === 'string'
          ? JSON.parse(listing.category)
          : listing.category;

        categoryId = categoryData.id || categoryData.categoryId || listing.category;
        categoryName = categoryData.name || categoryData.categoryName || 'Unknown';
      } catch (error) {
        // If it's not JSON, treat it as a plain category ID
        categoryId = listing.category;
      }
    }

    console.log(`   Category: ${categoryId} (${categoryName})`);
    console.log(`   Condition: ${listing.condition || 'Not specified'}`);

    const offerData = {
      sku: sku,
      marketplaceId: 'EBAY_US',
      format: 'FIXED_PRICE',
      availableQuantity: listing.quantityAvailable || 1,
      categoryId: categoryId,
      listingDescription: listing.listingDescription || listing.listingName,
      listingPolicies: {
        fulfillmentPolicyId: fulfillmentPolicyId,
        ...(paymentPolicyId && { paymentPolicyId }),
        ...(returnPolicyId && { returnPolicyId }),
      },
      pricingSummary: {
        price: {
          value: listing.price.toString(),
          currency: listing.currency || 'USD',
        },
      },
      listingDuration: 'GTC', // Good 'til cancelled
    };

    // Add merchant location (required by eBay)
    if (merchantLocationKey) {
      offerData.merchantLocationKey = merchantLocationKey;
    }

    console.log('📝 eBay Offer Data:', JSON.stringify(offerData, null, 2));

    try {
      const response = await axios.post(
        `${EBAY_ENV}/sell/inventory/v1/offer`,
        offerData,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
            'Content-Language': 'en-US',
          },
        }
      );

      console.log(`✅ Created eBay offer: ${response.data.offerId}`);
      return response.data.offerId;
    } catch (error) {
      console.error('Failed to create eBay offer:', JSON.stringify(error.response?.data, null, 2) || error.message);

      // Show detailed error parameters if available
      if (error.response?.data?.errors?.[0]?.parameters) {
        console.error('Error parameters:', error.response.data.errors[0].parameters);
      }

      // Check if it's a condition error
      const errorMessage = error.response?.data?.errors?.[0]?.message || '';
      if (errorMessage.includes('condition') || errorMessage.toLowerCase().includes('invalid item condition')) {
        console.warn('\n⚠️  CONDITION ERROR - Condition is invalid for this category');
        console.log(`   - Category ID: ${categoryId} (${categoryName})`);
        console.log(`   - Attempted Condition: ${listing.condition}`);
        console.log('   - Retrying without condition in the inventory item...\n');

        // Try to recreate the inventory item WITHOUT condition
        try {
          console.log('🔄 Recreating inventory item without condition...');
          await this.createInventoryItemWithoutCondition(listing, accessToken, merchantLocationKey);

          // Retry offer creation
          console.log('🔄 Retrying offer creation...');
          const retryResponse = await axios.post(
            `${EBAY_ENV}/sell/inventory/v1/offer`,
            offerData,
            {
              headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
                'Content-Language': 'en-US',
              },
            }
          );

          console.log(`✅ Created eBay offer (without condition): ${retryResponse.data.offerId}`);
          return retryResponse.data.offerId;
        } catch (retryError) {
          console.error('❌ Retry also failed:', retryError.response?.data || retryError.message);
          console.error('\n💡 CONDITION ERROR HELP:');
          console.error(`   - Category ID: ${categoryId} (${categoryName})`);
          console.error(`   - This category doesn't support the condition you specified`);
          console.error('   - Solution: Use the category search to find a more specific category, or select a different condition');
          console.error(`   - Get valid conditions: GET /api/ebay/categories/${categoryId}/conditions\n`);

          throw new Error(`eBay offer creation failed: Invalid condition for category ${categoryId}. ${errorMessage}`);
        }
      }

      throw new Error(`eBay offer creation failed: ${error.response?.data?.errors?.[0]?.message || error.message}`);
    }
  }

  /**
   * Publish an offer to eBay
   */
  async publishOffer(offerId, accessToken) {
    const EBAY_ENV = process.env.EBAY_ENVIRONMENT === 'production'
      ? 'https://api.ebay.com'
      : 'https://api.sandbox.ebay.com';

    try {
      const response = await axios.post(
        `${EBAY_ENV}/sell/inventory/v1/offer/${offerId}/publish`,
        {},
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
        }
      );

      console.log(`✅ Published eBay offer: ${offerId} -> Listing ID: ${response.data.listingId}`);
      return {
        listingId: response.data.listingId,
        status: response.data.status,
      };
    } catch (error) {
      console.error('Failed to publish eBay offer:', error.response?.data || error.message);
      throw new Error(`eBay publish failed: ${error.response?.data?.errors?.[0]?.message || error.message}`);
    }
  }

  /**
   * Main function to publish a listing to eBay
   */
  async publishToEbay(listing) {
    console.log(`📤 Starting eBay publish for listing: ${listing.listingName}`);

    try {
      // Get access token
      const accessToken = await this.getAccessToken();

      // Get or create merchant location
      const merchantLocationKey = await this.getOrCreateMerchantLocation(accessToken);

      // Step 1: Create inventory item
      const sku = await this.createInventoryItem(listing, accessToken, merchantLocationKey);

      // Step 2: Create or update offer
      const offerId = await this.createOrUpdateOffer(listing, sku, accessToken, merchantLocationKey);

      // Step 3: Publish offer
      const publishResult = await this.publishOffer(offerId, accessToken);

      // Update marketplace listing in database
      await this.prisma.marketplaceListing.updateMany({
        where: {
          listingId: listing.id,
          marketplace: 'ebay',
        },
        data: {
          marketplaceListingId: publishResult.listingId,
          marketplaceUrl: `https://www.ebay.com/itm/${publishResult.listingId}`,
          marketplaceStatus: 'active',
          listedAt: new Date(),
          lastSyncedAt: new Date(),
          marketplaceData: JSON.stringify({
            sku: sku,
            offerId: offerId,
            listingId: publishResult.listingId,
          }),
        },
      });

      console.log(`✅ Successfully published to eBay: ${listing.listingName}`);

      return {
        success: true,
        listingId: publishResult.listingId,
        url: `https://www.ebay.com/itm/${publishResult.listingId}`,
      };
    } catch (error) {
      console.error(`❌ Failed to publish to eBay:`, error.message);

      // Update marketplace listing with error
      await this.prisma.marketplaceListing.updateMany({
        where: {
          listingId: listing.id,
          marketplace: 'ebay',
        },
        data: {
          marketplaceStatus: 'error',
          errorMessage: error.message,
          lastSyncedAt: new Date(),
        },
      });

      throw error;
    }
  }

  /**
   * Helper: Map condition to eBay condition enum
   * Reference: https://developer.ebay.com/api-docs/sell/static/metadata/condition-id-values.html
   */
  mapConditionToEbay(condition) {
    if (!condition) {
      console.warn('⚠️  No condition provided, skipping condition field');
      return null;
    }

    // Map to official eBay Inventory API condition values
    const conditionMap = {
      'New': 'NEW',
      'New Other': 'NEW_OTHER',
      'New with Defects': 'NEW_WITH_DEFECTS',
      'Certified Refurbished': 'CERTIFIED_REFURBISHED',
      'Seller Refurbished': 'SELLER_REFURBISHED',
      'Like New': 'LIKE_NEW',
      'Used - Excellent': 'USED_EXCELLENT',
      'Used - Very Good': 'USED_VERY_GOOD',
      'Used - Good': 'USED_GOOD',
      'Used - Acceptable': 'USED_ACCEPTABLE',
      'For Parts or Not Working': 'FOR_PARTS_OR_NOT_WORKING',
      // Common aliases
      'Excellent': 'USED_EXCELLENT',
      'Very Good': 'USED_VERY_GOOD',
      'Good': 'USED_GOOD',
      'Acceptable': 'USED_ACCEPTABLE',
      'Used': 'USED_EXCELLENT',
      'For Parts': 'FOR_PARTS_OR_NOT_WORKING',
    };

    const mapped = conditionMap[condition];

    if (!mapped) {
      console.warn(`⚠️  Unknown condition "${condition}", using USED_EXCELLENT as default`);
      return 'USED_EXCELLENT';
    }

    return mapped;
  }


  /**
   * Helper: Parse item specifics from JSON string to eBay format
   * eBay expects: { "Brand": ["Nike"], "Color": ["Red"] } - values must be arrays
   */
  parseItemSpecifics(itemSpecificsStr) {
    if (!itemSpecificsStr) return {};

    try {
      const specifics = typeof itemSpecificsStr === 'string'
        ? JSON.parse(itemSpecificsStr)
        : itemSpecificsStr;

      // Ensure all values are arrays as eBay requires
      const formatted = {};
      for (const [key, value] of Object.entries(specifics)) {
        if (Array.isArray(value)) {
          formatted[key] = value;
        } else if (value !== null && value !== undefined && value !== '') {
          formatted[key] = [String(value)];
        }
      }

      return formatted;
    } catch (error) {
      console.error('Failed to parse item specifics:', error);
      return {};
    }
  }
}

module.exports = EbayListingService;
