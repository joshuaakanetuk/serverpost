const express = require('express');
const axios = require('axios');
const router = express.Router();

// eBay OAuth configuration
const EBAY_CONFIG = {
  sandbox: {
    authUrl: 'https://auth.sandbox.ebay.com/oauth2/authorize',
    tokenUrl: 'https://api.sandbox.ebay.com/identity/v1/oauth2/token',
    apiUrl: 'https://api.sandbox.ebay.com',
  },
  production: {
    authUrl: 'https://auth.ebay.com/oauth2/authorize',
    tokenUrl: 'https://api.ebay.com/identity/v1/oauth2/token',
    apiUrl: 'https://api.ebay.com',
  }
};

// Use sandbox for development, production for live
const USE_SANDBOX = process.env.EBAY_ENVIRONMENT !== 'production';
const EBAY_ENV = USE_SANDBOX ? EBAY_CONFIG.sandbox : EBAY_CONFIG.production;

// Required scopes for selling
const EBAY_SCOPES = [
  'https://api.ebay.com/oauth/api_scope/sell.inventory',
  'https://api.ebay.com/oauth/api_scope/sell.marketing',
  'https://api.ebay.com/oauth/api_scope/sell.account',
  'https://api.ebay.com/oauth/api_scope/sell.fulfillment',
].join(' ');

// Helper function to check if token is expired
const isTokenExpired = (expiresAt) => {
  return new Date(expiresAt) <= new Date();
};

// Helper function to refresh access token
const refreshAccessToken = async (refreshToken) => {
  const credentials = Buffer.from(
    `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
  ).toString('base64');

  const response = await axios.post(
    EBAY_ENV.tokenUrl,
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

  return response.data;
};

module.exports = (prisma) => {
  // ============================================
  // EBAY SEARCH ENDPOINTS
  // ============================================

  // Search eBay for similar items
  router.get('/search', async (req, res) => {
    try {
      const { query, limit = 10 } = req.query;

      if (!query) {
        return res.status(400).json({ error: 'Search query is required' });
      }

      // Check if we have valid eBay credentials
      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID and EBAY_CERT_ID in environment variables',
        });
      }

      // Get application token (not user token) for public API access
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      // Get OAuth token
      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const accessToken = tokenResponse.data.access_token;

      // Search eBay using Browse API
      const searchResponse = await axios.get(
        `${EBAY_ENV.apiUrl}/buy/browse/v1/item_summary/search`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
          },
          params: {
            q: query,
            limit: Math.min(parseInt(limit), 50),
            filter: 'buyingOptions:{FIXED_PRICE}',
          },
        }
      );

      // Format results
      const items = searchResponse.data.itemSummaries || [];
      const formattedResults = items.map(item => ({
        itemId: item.itemId,
        title: item.title,
        price: item.price?.value || 0,
        currency: item.price?.currency || 'USD',
        condition: item.condition || 'Used',
        imageUrl: item.image?.imageUrl || item.thumbnailImages?.[0]?.imageUrl || null,
        itemUrl: item.itemWebUrl,
        seller: item.seller?.username || 'Unknown',
        categoryPath: item.categoryPath || '',
        categories: item.categories || [],
      }));

      res.json({
        total: searchResponse.data.total || 0,
        results: formattedResults,
      });
    } catch (error) {
      console.error('eBay search error:', error.response?.data || error.message);
      res.status(500).json({
        error: 'Failed to search eBay',
        message: error.response?.data?.errors?.[0]?.message || error.message,
      });
    }
  });

  // Get detailed eBay item information
  router.get('/item/:itemId', async (req, res) => {
    try {
      const { itemId } = req.params;

      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID and EBAY_CERT_ID in environment variables',
        });
      }

      // Get application token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const accessToken = tokenResponse.data.access_token;

      // Get item details
      const itemResponse = await axios.get(
        `${EBAY_ENV.apiUrl}/buy/browse/v1/item/${itemId}`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
          },
        }
      );

      const item = itemResponse.data;

      // Extract primary category (the most specific/leaf category)
      let primaryCategory = null;
      if (item.categoryPath) {
        // categoryPath looks like: "Electronics|Computers/Tablets & Networking|Laptops & Netbooks"
        const categories = item.categoryPath.split('|');
        const leafCategory = categories[categories.length - 1];

        // If the item has a categoryId, use it
        if (item.categoryId) {
          primaryCategory = {
            id: item.categoryId,
            name: leafCategory,
            path: item.categoryPath,
          };
        } else {
          // Try to find the category ID from the category list
          const itemCategories = item.categories || [];
          if (itemCategories.length > 0) {
            const lastCategory = itemCategories[itemCategories.length - 1];
            primaryCategory = {
              id: lastCategory.categoryId,
              name: lastCategory.categoryName || leafCategory,
              path: item.categoryPath,
            };
          }
        }
      }

      // Format detailed item data
      const formattedItem = {
        itemId: item.itemId,
        title: item.title,
        description: item.description || item.shortDescription || '',
        price: item.price?.value || 0,
        currency: item.price?.currency || 'USD',
        condition: item.condition || 'Used',
        conditionDescription: item.conditionDescription || '',
        images: item.image?.imageUrl ? [item.image.imageUrl] : [],
        itemUrl: item.itemWebUrl,
        seller: item.seller?.username || 'Unknown',
        categoryPath: item.categoryPath || '',
        categories: item.categories || [],
        primaryCategory: primaryCategory,
        // Also include the raw category data for reference
        categoryId: item.categoryId,
      };

      res.json(formattedItem);
    } catch (error) {
      console.error('eBay item fetch error:', error.response?.data || error.message);
      res.status(500).json({
        error: 'Failed to fetch eBay item',
        message: error.response?.data?.errors?.[0]?.message || error.message,
      });
    }
  });

  // Get category aspects (required fields and item specifics) for a category
  router.get('/categories/:categoryId/aspects', async (req, res) => {
    try {
      const { categoryId } = req.params;

      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID and EBAY_CERT_ID in environment variables',
        });
      }

      // Get application token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const accessToken = tokenResponse.data.access_token;

      // Get item aspects for the category using Taxonomy API
      const response = await axios.get(
        `${EBAY_ENV.apiUrl}/commerce/taxonomy/v1/category_tree/0/get_item_aspects_for_category`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
          params: {
            category_id: categoryId,
          },
        }
      );

      const aspects = response.data.aspects || [];

      // Separate condition from other aspects
      const conditionAspect = aspects.find(aspect =>
        aspect.localizedAspectName?.toLowerCase() === 'condition'
      );

      const otherAspects = aspects.filter(aspect =>
        aspect.localizedAspectName?.toLowerCase() !== 'condition'
      );

      // Format conditions
      let conditions = [];
      if (conditionAspect && conditionAspect.aspectValues) {
        conditions = conditionAspect.aspectValues.map(value => ({
          value: value.localizedValue,
          conditionId: mapConditionToInventoryEnum(value.localizedValue)
        }));
      } else {
        // Default conditions
        conditions = [
          { value: 'New', conditionId: 'NEW' },
          { value: 'Used', conditionId: 'USED_EXCELLENT' },
          { value: 'For Parts or Not Working', conditionId: 'FOR_PARTS_OR_NOT_WORKING' }
        ];
      }

      // Format required and recommended aspects
      const requiredAspects = otherAspects
        .filter(aspect => aspect.aspectConstraint?.aspectRequired)
        .map(aspect => ({
          name: aspect.localizedAspectName,
          dataType: aspect.aspectConstraint?.itemToAspectCardinality || 'SINGLE',
          required: true,
          values: aspect.aspectValues?.map(v => v.localizedValue) || [],
          aspectMode: aspect.aspectConstraint?.aspectMode || 'FREE_TEXT',
          maxLength: aspect.aspectConstraint?.aspectMaxLength,
        }));

      const recommendedAspects = otherAspects
        .filter(aspect => !aspect.aspectConstraint?.aspectRequired && aspect.relevanceIndicator?.searchCount > 1000)
        .map(aspect => ({
          name: aspect.localizedAspectName,
          dataType: aspect.aspectConstraint?.itemToAspectCardinality || 'SINGLE',
          required: false,
          values: aspect.aspectValues?.map(v => v.localizedValue) || [],
          aspectMode: aspect.aspectConstraint?.aspectMode || 'FREE_TEXT',
          maxLength: aspect.aspectConstraint?.aspectMaxLength,
        }));

      res.json({
        categoryId,
        conditions,
        requiredAspects,
        recommendedAspects,
        totalAspects: aspects.length,
      });
    } catch (error) {
      console.error('Failed to fetch category aspects:', error.response?.data || error.message);

      // Return defaults on error
      res.json({
        categoryId: req.params.categoryId,
        conditions: [
          { value: 'New', conditionId: 'NEW' },
          { value: 'Used', conditionId: 'USED_EXCELLENT' },
          { value: 'For Parts or Not Working', conditionId: 'FOR_PARTS_OR_NOT_WORKING' }
        ],
        requiredAspects: [],
        recommendedAspects: [],
        totalAspects: 0,
        error: 'Failed to fetch category details, showing defaults'
      });
    }
  });

  // Get valid item conditions for a specific category
  router.get('/categories/:categoryId/conditions', async (req, res) => {
    try {
      const { categoryId } = req.params;

      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID and EBAY_CERT_ID in environment variables',
        });
      }

      // Get application token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const accessToken = tokenResponse.data.access_token;

      // Get item condition policies for the category using Taxonomy API
      const response = await axios.get(
        `${EBAY_ENV.apiUrl}/commerce/taxonomy/v1/category_tree/0/get_item_aspects_for_category`,
        {
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
          params: {
            category_id: categoryId,
          },
        }
      );

      // Extract condition values from the response
      const aspects = response.data.aspects || [];
      const conditionAspect = aspects.find(aspect =>
        aspect.localizedAspectName?.toLowerCase() === 'condition'
      );

      let conditions = [];
      if (conditionAspect && conditionAspect.aspectValues) {
        conditions = conditionAspect.aspectValues.map(value => ({
          value: value.localizedValue,
          // Map to Inventory API condition enum
          conditionId: mapConditionToInventoryEnum(value.localizedValue)
        }));
      } else {
        // Default conditions if none specified
        conditions = [
          { value: 'New', conditionId: 'NEW' },
          { value: 'Used', conditionId: 'USED_EXCELLENT' },
          { value: 'For Parts or Not Working', conditionId: 'FOR_PARTS_OR_NOT_WORKING' }
        ];
      }

      res.json({ conditions });
    } catch (error) {
      console.error('Failed to fetch category conditions:', error.response?.data || error.message);

      // Return default conditions on error
      res.json({
        conditions: [
          { value: 'New', conditionId: 'NEW' },
          { value: 'Used', conditionId: 'USED_EXCELLENT' },
          { value: 'For Parts or Not Working', conditionId: 'FOR_PARTS_OR_NOT_WORKING' }
        ]
      });
    }
  });

  // Helper function to map condition display names to Inventory API enums
  function mapConditionToInventoryEnum(conditionName) {
    const mapping = {
      'New': 'NEW',
      'New other (see details)': 'NEW_OTHER',
      'New with defects': 'NEW_WITH_DEFECTS',
      'Manufacturer refurbished': 'CERTIFIED_REFURBISHED',
      'Seller refurbished': 'SELLER_REFURBISHED',
      'Used': 'USED_EXCELLENT',
      'Like New': 'LIKE_NEW',
      'Very Good': 'USED_VERY_GOOD',
      'Good': 'USED_GOOD',
      'Acceptable': 'USED_ACCEPTABLE',
      'For parts or not working': 'FOR_PARTS_OR_NOT_WORKING',
    };

    return mapping[conditionName] || 'USED_EXCELLENT';
  }

  // Get eBay categories using Taxonomy API getCategorySuggestions
  router.get('/categories', async (req, res) => {
    try {
      const { categoryId, keywords, q } = req.query;
      const searchQuery = keywords || q;

      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID and EBAY_CERT_ID in environment variables',
        });
      }

      // Get application token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      const accessToken = tokenResponse.data.access_token;

      // If categoryId is provided, get subcategories
      if (categoryId) {
        // Get subcategories for a specific category
        const categoryResponse = await axios.get(
          `${EBAY_ENV.apiUrl}/commerce/taxonomy/v1/category_tree/0/get_category_subtree`,
          {
            headers: {
              'Authorization': `Bearer ${accessToken}`,
            },
            params: {
              category_id: categoryId,
            },
          }
        );

        const subcategories = categoryResponse.data.categorySubtreeNode?.childCategoryTreeNodes || [];
        const formattedCategories = subcategories.map(cat => ({
          categoryId: cat.category.categoryId,
          categoryName: cat.category.categoryName,
          leafCategory: cat.category.categoryTreeNodeLevel >= 4, // eBay typically has max 4 levels
          parentCategoryId: categoryId,
        }));

        res.json({ categories: formattedCategories });
      } else if (searchQuery) {
        // Use Taxonomy API getCategorySuggestions for keyword-based suggestions
        console.log(`🔍 Getting category suggestions for: "${searchQuery}"`);

        try {
          const suggestionsResponse = await axios.get(
            `${EBAY_ENV.apiUrl}/commerce/taxonomy/v1/category_tree/0/get_category_suggestions`,
            {
              headers: {
                'Authorization': `Bearer ${accessToken}`,
              },
              params: {
                q: searchQuery,
              },
            }
          );

          const suggestions = suggestionsResponse.data.categorySuggestions || [];
          const formattedCategories = suggestions.map(suggestion => ({
            categoryId: suggestion.category.categoryId,
            categoryName: suggestion.category.categoryName,
            categoryTreeNodeLevel: suggestion.categoryTreeNodeLevel,
            categoryTreeNodeAncestors: suggestion.categoryTreeNodeAncestors || [],
            relevancy: suggestion.relevancy || 'LOW',
          }));

          console.log(`✅ Found ${formattedCategories.length} category suggestions`);
          res.json({ categories: formattedCategories });
        } catch (taxonomyError) {
          // Fallback to Browse API if Taxonomy API fails
          console.warn('⚠️ Taxonomy API failed, falling back to Browse API:', taxonomyError.message);

          const searchResponse = await axios.get(
            `${EBAY_ENV.apiUrl}/buy/browse/v1/item_summary/search`,
            {
              headers: {
                'Authorization': `Bearer ${accessToken}`,
                'X-EBAY-C-MARKETPLACE-ID': 'EBAY_US',
              },
              params: {
                q: searchQuery,
                limit: 1,
              },
            }
          );

          const categories = searchResponse.data.itemSummaries?.[0]?.categories || [];
          res.json({ categories });
        }
      } else {
        // Return root categories
        const rootCategories = [
          { categoryId: '550', categoryName: 'Art' },
          { categoryId: '2984', categoryName: 'Baby' },
          { categoryId: '267', categoryName: 'Books, Movies & Music' },
          { categoryId: '11450', categoryName: 'Clothing, Shoes & Accessories' },
          { categoryId: '58058', categoryName: 'Collectibles' },
          { categoryId: '9355', categoryName: 'Computers/Tablets & Networking' },
          { categoryId: '293', categoryName: 'Consumer Electronics' },
          { categoryId: '12576', categoryName: 'Health & Beauty' },
          { categoryId: '11700', categoryName: 'Home & Garden' },
          { categoryId: '281', categoryName: 'Jewelry & Watches' },
          { categoryId: '11232', categoryName: 'Sporting Goods' },
          { categoryId: '220', categoryName: 'Toys & Hobbies' },
        ];
        res.json({ categories: rootCategories });
      }
    } catch (error) {
      console.error('eBay category lookup error:', error.response?.data || error.message);
      res.status(500).json({
        error: 'Failed to fetch categories',
        message: error.response?.data?.errors?.[0]?.message || error.message,
      });
    }
  });

  // ============================================
  // EBAY OAUTH ENDPOINTS
  // ============================================

  // Get eBay connection status
  router.get('/auth/status', async (req, res) => {
    try {
      const userId = 'default_user'; // For now, single user system

      const auth = await prisma.ebayAuth.findUnique({
        where: { userId },
      });

      console.log('[eBay Auth Status] Checking auth status...', {
        found: !!auth,
        isActive: auth?.isActive,
        expiresAt: auth?.expiresAt,
      });

      if (!auth) {
        console.log('[eBay Auth Status] No auth record found');
        return res.json({ connected: false });
      }

      if (!auth.isActive) {
        console.log('[eBay Auth Status] Auth is inactive');
        return res.json({ connected: false, error: 'Connection is inactive' });
      }

      // Check if token is expired (with 5 minute buffer)
      const expiresAt = new Date(auth.expiresAt);
      const now = new Date();
      const bufferMs = 5 * 60 * 1000; // 5 minutes
      const isExpiringSoon = expiresAt.getTime() - now.getTime() < bufferMs;

      console.log('[eBay Auth Status] Token expiration check:', {
        expiresAt: expiresAt.toISOString(),
        now: now.toISOString(),
        isExpired: expiresAt <= now,
        isExpiringSoon,
      });

      if (isExpiringSoon || expiresAt <= now) {
        // Try to refresh
        console.log('[eBay Auth Status] Token expired or expiring soon, attempting refresh...');
        try {
          const tokenData = await refreshAccessToken(auth.refreshToken);

          // Update token in database
          const newExpiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
          await prisma.ebayAuth.update({
            where: { userId },
            data: {
              accessToken: tokenData.access_token,
              expiresAt: newExpiresAt,
            },
          });

          console.log('[eBay Auth Status] Token refreshed successfully:', {
            newExpiresAt: newExpiresAt.toISOString(),
          });

          return res.json({
            connected: true,
            expiresAt: newExpiresAt.toISOString(),
            environment: USE_SANDBOX ? 'sandbox' : 'production',
            refreshed: true,
          });
        } catch (error) {
          console.error('[eBay Auth Status] Token refresh failed:', error.message);
          // Don't mark as inactive immediately, just report the error
          // The refresh token might be temporarily failing
          return res.json({
            connected: false,
            error: `Token refresh failed: ${error.message}`,
            needsReconnect: true,
          });
        }
      }

      console.log('[eBay Auth Status] Token is valid');
      res.json({
        connected: true,
        expiresAt: auth.expiresAt.toISOString(),
        environment: USE_SANDBOX ? 'sandbox' : 'production'
      });
    } catch (error) {
      console.error('[eBay Auth Status] Error:', error);
      res.status(500).json({ error: 'Failed to check eBay status', message: error.message });
    }
  });

  // Initiate eBay OAuth flow
  router.get('/auth/init', async (req, res) => {
    try {
      // Check if credentials are configured
      if (!process.env.EBAY_APP_ID || !process.env.EBAY_CERT_ID || !process.env.EBAY_REDIRECT_URI) {
        return res.status(500).json({
          error: 'eBay credentials not configured',
          message: 'Please set EBAY_APP_ID, EBAY_CERT_ID, and EBAY_REDIRECT_URI (RuName) in environment variables',
        });
      }

      // Generate state token for CSRF protection (in production, store this and verify)
      const state = Buffer.from(Date.now().toString()).toString('base64');

      // eBay OAuth consent request URL
      // Note: redirect_uri should be the RuName, not the actual URL
      // The actual URL is configured in eBay Developer Portal for this RuName
      const authUrl = new URL(EBAY_ENV.authUrl);
      authUrl.searchParams.append('client_id', process.env.EBAY_APP_ID);
      authUrl.searchParams.append('redirect_uri', process.env.EBAY_REDIRECT_URI); // This is the RuName
      authUrl.searchParams.append('response_type', 'code');
      authUrl.searchParams.append('scope', EBAY_SCOPES);
      authUrl.searchParams.append('state', state);

      console.log('[eBay OAuth Init] Generated auth URL:', authUrl.toString());

      res.json({ authUrl: authUrl.toString() });
    } catch (error) {
      console.error('[eBay OAuth Init] Error:', error);
      res.status(500).json({ error: 'Failed to initiate eBay auth', message: error.message });
    }
  });

  // Exchange authorization code for tokens (called from frontend)
  router.post('/auth/exchange', async (req, res) => {
    try {
      const { code, state } = req.body;

      console.log('[eBay OAuth Exchange] Received code exchange request from frontend', { hasCode: !!code, state });

      if (!code) {
        console.error('[eBay OAuth Exchange] No authorization code provided');
        return res.status(400).json({
          success: false,
          error: 'No authorization code provided'
        });
      }

      // Exchange code for access token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      console.log('[eBay OAuth Exchange] Exchanging code for token...');

      // Exchange authorization code for access token
      // redirect_uri must match the RuName used in the authorization request
      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        new URLSearchParams({
          grant_type: 'authorization_code',
          code: code,
          redirect_uri: process.env.EBAY_REDIRECT_URI, // RuName must match
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      console.log('[eBay OAuth Exchange] Token exchange successful');

      const tokenData = tokenResponse.data;
      const userId = 'default_user'; // For now, single user system

      // Calculate expiration time
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

      console.log('[eBay OAuth Exchange] Token received, expires at:', expiresAt.toISOString());

      // Store or update tokens in database
      const savedAuth = await prisma.ebayAuth.upsert({
        where: { userId },
        update: {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          tokenType: tokenData.token_type,
          expiresAt,
          scope: EBAY_SCOPES,
          isActive: true,
        },
        create: {
          userId,
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          tokenType: tokenData.token_type,
          expiresAt,
          scope: EBAY_SCOPES,
          isActive: true,
        },
      });

      console.log('[eBay OAuth Exchange] Auth saved to database:', {
        userId: savedAuth.userId,
        isActive: savedAuth.isActive,
        expiresAt: savedAuth.expiresAt.toISOString(),
      });

      res.json({
        success: true,
        message: 'eBay account connected successfully',
        expiresAt: savedAuth.expiresAt.toISOString(),
      });
    } catch (error) {
      console.error('[eBay OAuth Exchange] Error:', error.response?.data || error.message);
      res.status(500).json({
        success: false,
        error: 'Failed to exchange authorization code',
        message: error.response?.data?.errors?.[0]?.message || error.message
      });
    }
  });

  // Handle eBay OAuth callback (fallback for backend redirect configuration)
  router.get('/auth/callback', async (req, res) => {
    try {
      const { code, state } = req.query;

      console.log('[eBay OAuth Callback] Received callback', { hasCode: !!code, state });

      if (!code) {
        console.error('[eBay OAuth Callback] No authorization code provided');
        return res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}/settings?ebay_error=true&reason=no_code`);
      }

      // Exchange code for access token
      const credentials = Buffer.from(
        `${process.env.EBAY_APP_ID}:${process.env.EBAY_CERT_ID}`
      ).toString('base64');

      console.log('[eBay OAuth Callback] Exchanging code for token...');

      // Exchange authorization code for access token
      // redirect_uri must match the RuName used in the authorization request
      const tokenResponse = await axios.post(
        EBAY_ENV.tokenUrl,
        new URLSearchParams({
          grant_type: 'authorization_code',
          code: code,
          redirect_uri: process.env.EBAY_REDIRECT_URI, // RuName must match
        }),
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Authorization': `Basic ${credentials}`,
          },
        }
      );

      console.log('[eBay OAuth Callback] Token exchange successful');

      const tokenData = tokenResponse.data;
      const userId = 'default_user'; // For now, single user system

      // Calculate expiration time
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);

      console.log('[eBay OAuth Callback] Token received, expires at:', expiresAt.toISOString());

      // Store or update tokens in database
      const savedAuth = await prisma.ebayAuth.upsert({
        where: { userId },
        update: {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          tokenType: tokenData.token_type,
          expiresAt,
          scope: EBAY_SCOPES,
          isActive: true,
        },
        create: {
          userId,
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token,
          tokenType: tokenData.token_type,
          expiresAt,
          scope: EBAY_SCOPES,
          isActive: true,
        },
      });

      console.log('[eBay OAuth Callback] Auth saved to database:', {
        userId: savedAuth.userId,
        isActive: savedAuth.isActive,
        expiresAt: savedAuth.expiresAt.toISOString(),
      });

      // Redirect to frontend settings page with success
      const redirectUrl = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/settings?ebay_connected=true`;
      console.log('[eBay OAuth Callback] Redirecting to:', redirectUrl);
      res.redirect(redirectUrl);
    } catch (error) {
      console.error('[eBay OAuth Callback] Error:', error.response?.data || error.message);
      res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}/settings?ebay_error=true&reason=token_exchange_failed`);
    }
  });

  // Refresh eBay access token
  router.post('/auth/refresh', async (req, res) => {
    try {
      const userId = 'default_user'; // For now, single user system

      const auth = await prisma.ebayAuth.findUnique({
        where: { userId },
      });

      if (!auth || !auth.isActive) {
        return res.status(404).json({ error: 'eBay not connected' });
      }

      const tokenData = await refreshAccessToken(auth.refreshToken);

      // Update token in database
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000);
      await prisma.ebayAuth.update({
        where: { userId },
        data: {
          accessToken: tokenData.access_token,
          expiresAt,
        },
      });

      res.json({
        success: true,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      console.error('Token refresh error:', error.response?.data || error.message);
      res.status(500).json({ error: 'Failed to refresh token', message: error.message });
    }
  });

  // Revoke eBay connection
  router.post('/auth/revoke', async (req, res) => {
    try {
      const userId = 'default_user'; // For now, single user system

      const auth = await prisma.ebayAuth.findUnique({
        where: { userId },
      });

      if (!auth) {
        return res.status(404).json({ error: 'eBay not connected' });
      }

      // Mark as inactive in database
      await prisma.ebayAuth.update({
        where: { userId },
        data: { isActive: false },
      });

      // Optionally, call eBay's revoke endpoint (not always necessary)
      // eBay doesn't have a standard revoke endpoint, so just deactivating is sufficient

      res.json({ success: true, message: 'eBay connection revoked' });
    } catch (error) {
      res.status(500).json({ error: 'Failed to revoke connection', message: error.message });
    }
  });

  return router;
};
