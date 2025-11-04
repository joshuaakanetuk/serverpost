# eBay Listing Integration Setup

## Overview

The application now supports automatic publishing of listings to eBay through the eBay Inventory API. When you create a listing and select eBay as a marketplace, the system will automatically create the listing on eBay when published.

## Prerequisites

### 1. eBay Developer Account

1. Sign up at https://developer.ebay.com/
2. Create an application in the Developer Portal
3. Get your App ID (Client ID) and Cert ID (Client Secret)

### 2. Environment Variables

Add these to your `.env` file:

```env
# eBay API Credentials
EBAY_APP_ID=your_app_id_here
EBAY_CERT_ID=your_cert_id_here
EBAY_REDIRECT_URI=http://localhost:3000/api/ebay/auth/callback
EBAY_ENVIRONMENT=sandbox  # or 'production' for live

# eBay Business Policies (Optional but Recommended)
# Create these in your eBay Seller Hub
EBAY_FULFILLMENT_POLICY_ID=your_fulfillment_policy_id
EBAY_PAYMENT_POLICY_ID=your_payment_policy_id
EBAY_RETURN_POLICY_ID=your_return_policy_id

# Frontend URL
FRONTEND_URL=http://localhost:5173
```

### 3. eBay OAuth Scopes

The application requires these OAuth scopes:
- `https://api.ebay.com/oauth/api_scope/sell.inventory`
- `https://api.ebay.com/oauth/api_scope/sell.marketing`
- `https://api.ebay.com/oauth/api_scope/sell.account`
- `https://api.ebay.com/oauth/api_scope/sell.fulfillment`

These are automatically requested during the OAuth flow.

## Setup Steps

### 1. Connect eBay Account

1. Navigate to Settings in the application
2. Click "Connect eBay Account"
3. Authorize the application on eBay
4. You'll be redirected back with a success message

### 2. Set Up Business Policies (Recommended)

Before publishing listings, set up these policies in eBay Seller Hub:

**Payment Policy:**
- PayPal, credit cards, etc.
- Payment instructions

**Return Policy:**
- Return window (e.g., 30 days)
- Who pays return shipping
- Refund type

**Fulfillment (Shipping) Policy:**
- Domestic shipping services and costs
- International shipping options
- Handling time

After creating these policies:
1. Get their IDs from eBay Seller Hub
2. Add them to your `.env` file
3. Restart the server

### 3. Create a Listing

When creating a listing:

1. **Required Fields:**
   - Inventory Item (with images)
   - Listing Name
   - Price
   - Quantity Available
   - Category (search and select eBay category)

2. **Recommended Fields:**
   - Listing Description
   - Condition
   - SKU
   - Shipping Weight & Dimensions
   - Item Specifics (brand, color, size, etc.)

3. **Select eBay Marketplace:**
   - In the Marketplaces section, check "ebay"

4. **Publish Options:**
   - **Draft:** Save without publishing
   - **Schedule:** Set a publish date for automatic publishing
   - **Publish Now:** Immediately publish to eBay

## How It Works

### Automatic Publishing (Scheduled)

1. Create a listing with status "draft"
2. Set a publish date in the future
3. Select eBay in marketplaces
4. The scheduler runs every minute
5. When publish time arrives, the system:
   - Creates an inventory item on eBay
   - Creates an offer for that item
   - Publishes the offer
   - Updates the database with eBay listing ID and URL

### Manual Publishing

1. Create a listing with eBay selected
2. Click "Publish Now" button
3. System immediately publishes to eBay
4. Status updates in real-time

### Publishing Process

The system uses eBay's Inventory API with these steps:

1. **Create Inventory Item:**
   - SKU-based inventory management
   - Product details, images, condition
   - Package weight and dimensions

2. **Create Offer:**
   - Pricing information
   - Category assignment
   - Quantity available
   - Business policies (payment, return, fulfillment)

3. **Publish Offer:**
   - Makes the listing live on eBay
   - Returns eBay listing ID
   - Generates direct URL to listing

## Marketplace Status Indicators

In the listings table, marketplace badges show:

- **Gray (Pending):** Waiting to be published
- **Green (Active) ✓:** Successfully published, hover for eBay URL
- **Red (Error) ⚠️:** Publishing failed, hover for error details
- **Blue (Sold):** Item sold
- **Yellow (Ended):** Listing ended

## Troubleshooting

### "eBay account not connected"
- Go to Settings and reconnect your eBay account
- Check that OAuth tokens haven't expired

### "Failed to refresh eBay authentication"
- Your refresh token may be expired
- Disconnect and reconnect your eBay account

### "Category required" or "Invalid category"
- Use the category search in the listing form
- Select an official eBay category from suggestions
- Don't use custom category names

### "Business policies required"
- Set up policies in eBay Seller Hub
- Add policy IDs to `.env` file
- Restart the server

### "Insufficient images"
- eBay requires at least one image
- Make sure your inventory item has images attached

### Publishing fails silently
- Check server console logs for detailed errors
- Verify your eBay API credentials
- Ensure you're using the correct environment (sandbox/production)

## Testing with Sandbox

1. Set `EBAY_ENVIRONMENT=sandbox` in `.env`
2. Use eBay Sandbox credentials
3. Create a sandbox seller account at https://developer.ebay.com/sandbox
4. Test listings will appear in the sandbox, not production eBay

## Going Live

1. Switch to production credentials in `.env`
2. Set `EBAY_ENVIRONMENT=production`
3. Reconnect eBay account with production authorization
4. Verify all business policies are set up
5. Create a test listing to verify everything works

## Limitations

- Only supports fixed-price listings (not auctions yet)
- Uses Good 'til Cancelled (GTC) duration
- Single marketplace (EBAY_US) - multi-region coming soon
- Other marketplaces (Facebook, Depop, etc.) marked as pending

## Future Enhancements

- [ ] Auction-style listings support
- [ ] Multi-region eBay sites (UK, DE, AU, etc.)
- [ ] Bulk listing import/export
- [ ] Listing templates
- [ ] Automatic inventory sync
- [ ] Order management integration
- [ ] Repricing tools
- [ ] Analytics dashboard
