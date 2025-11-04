# Listing Scheduler Documentation

## Overview

The listing scheduler automatically publishes and ends listings at precise times. The scheduler runs every minute and processes:

1. **Scheduled Listings**: Draft listings with a `publishDate` in the past are automatically published
2. **Ending Listings**: Active listings with an `endDate` in the past are automatically ended

## How It Works

### Scheduler Service

Located at `services/scheduler.js`, the scheduler:

- Runs as a cron job every minute (`* * * * *`)
- Checks for draft listings where `publishDate <= now`
- Publishes those listings by updating status to `active`
- Updates marketplace listings to `active` status
- Checks for active listings where `endDate <= now`
- Ends those listings by updating status to `ended`

### Publishing Process

When a listing is published:

1. Listing status changes from `draft` to `active`
2. All associated marketplace listings are updated to `active` status
3. `listedAt` timestamp is recorded for each marketplace listing
4. Console logs confirm successful publication

### Ending Process

When a listing ends:

1. Listing status changes from `active` to `ended`
2. All associated marketplace listings are updated to `ended` status
3. Console logs confirm successful ending

## API Endpoints

### Get Scheduled Listings

```http
GET /api/listings/scheduled/upcoming
```

Returns all draft listings scheduled for future publication.

### Cancel Schedule

```http
POST /api/listings/:id/cancel-schedule
```

Removes the `publishDate` from a listing, keeping it in draft status.

### Publish Now

```http
POST /api/listings/:id/publish-now
```

Immediately publishes a listing, bypassing the schedule.

## Frontend Features

### Schedule Indicators

- **Status Column**: Shows countdown timer for scheduled listings (e.g., "in 2d 5h", "in 45m")
- **Hover Tooltip**: Displays exact scheduled date/time
- **Banner**: Shows count of scheduled listings at the top of the page

### Schedule Management

For scheduled listings, action buttons appear:

- **✓ Publish Now**: Immediately publishes the listing
- **× Cancel Schedule**: Removes the schedule, keeps listing as draft
- **✏️ Edit**: Edit listing details (coming soon)
- **🗑️ Delete**: Delete the listing

### Creating Scheduled Listings

In the Create Listing modal:

1. Fill in all listing details
2. Set the **Publish Date** to a future date/time
3. Optionally set an **End Date** for automatic ending
4. Save the listing with status `draft`
5. The scheduler will automatically publish at the scheduled time

## Technical Details

### Dependencies

- `node-cron`: Cron job scheduler for Node.js

### Initialization

The scheduler is initialized in `server.js`:

```javascript
const scheduler = new ListingScheduler(prisma);
scheduler.start();
```

### Error Handling

- If publishing fails, the listing status is set to `error`
- Errors are logged to console with detailed messages
- Failed listings remain in their current state

## Future Enhancements

1. **Marketplace API Integration**: Actually post listings to eBay, Facebook, etc.
2. **Retry Logic**: Automatically retry failed publications
3. **Email Notifications**: Notify users when listings are published or fail
4. **Batch Operations**: Bulk schedule/publish multiple listings
5. **Custom Schedules**: Recurring listings, seasonal schedules
6. **Analytics**: Track publication success rates and timing effectiveness
