const express = require('express');
const router = express.Router();

module.exports = (prisma, storageService) => {
  // Get all inventory items
  router.get('/', async (req, res) => {
    try {
      const inventory = await prisma.inventory.findMany({
        include: {
          media: true
        }
      });
      res.json(inventory);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch inventory', message: error.message });
    }
  });

  // Create new inventory item
  router.post('/', async (req, res) => {
    try {
      const { name, description, quantity, price, location, media } = req.body;

      // Validate required fields
      if (!name || !quantity || !price || !location) {
        return res.status(400).json({
          error: 'Missing required fields',
          required: ['name', 'quantity', 'price', 'location']
        });
      }

      // 1) Create inventory first
      const inventory = await prisma.inventory.create({
        data: {
          name,
          description: description || null,
          quantity: Number(quantity),
          price: Number(price),
          location
        }
      });

      // 2) Process media
      const mediaRecords = [];
      for (const dataUrl of media ?? []) {
        // Parse "data:image/png;base64,...."
        const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl);
        if (!match) continue;

        const mime = match[1]; // e.g. "image/png"
        const base64 = match[2];
        const buffer = Buffer.from(base64, 'base64');

        // Upload buffer and get URL
        if (!storageService.isConfigured()) {
          return res.status(500).json({
            error: 'Storage service not configured',
            message: 'Please configure S3 environment variables to upload images'
          });
        }

        try {
          const fileExtension = mime.split('/')[1]; // Extract extension from mime type
          const result = await storageService.uploadBuffer(buffer, fileExtension, mime);

          mediaRecords.push({
            url: result.url,
            type: mime,
            inventoryId: inventory.id
          });
        } catch (uploadError) {
          // Rollback: delete the inventory if upload fails
          await prisma.inventory.delete({ where: { id: inventory.id } });
          return res.status(500).json({
            error: 'Failed to upload images',
            message: uploadError.message
          });
        }
      }

      // 3) Create media records in database
      if (mediaRecords.length > 0) {
        await prisma.media.createMany({
          data: mediaRecords
        });
      }

      // 4) Fetch complete inventory with media
      const completeInventory = await prisma.inventory.findUnique({
        where: { id: inventory.id },
        include: { media: true }
      });

      res.status(201).json(completeInventory);
    } catch (error) {
      res.status(500).json({ error: 'Failed to create inventory', message: error.message });
    }
  });

  // Update an inventory item
  router.put('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const { name, description, quantity, price, location } = req.body ?? {};

      // Ensure there is at least one field to update
      if ([name, description, quantity, price, location].every(v => v === undefined)) {
        return res.status(400).json({
          error: 'No fields to update',
          message: 'Provide at least one of: name, description, quantity, price, location',
        });
      }

      // Check existence
      const existing = await prisma.inventory.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Inventory not found' });
      }

      // Build update payload with validation/coercion
      const data = {};
      if (name !== undefined) data.name = name;
      if (description !== undefined) data.description = description || null;
      if (location !== undefined) data.location = location;
      if (quantity !== undefined) {
        const q = Number(quantity);
        if (!Number.isFinite(q)) {
          return res.status(400).json({ error: 'Invalid quantity' });
        }
        data.quantity = q;
      }
      if (price !== undefined) {
        const p = Number(price);
        if (!Number.isFinite(p)) {
          return res.status(400).json({ error: 'Invalid price' });
        }
        data.price = p;
      }

      const updated = await prisma.inventory.update({
        where: { id },
        data,
        include: { media: true },
      });

      return res.json(updated);
    } catch (error) {
      return res.status(500).json({ error: 'Failed to update inventory', message: error.message });
    }
  });

  // Append images to an inventory item
  router.post('/:id/media', async (req, res) => {
    try {
      const { id } = req.params;
      const { media } = req.body ?? {};

      if (!Array.isArray(media) || media.length === 0) {
        return res.status(400).json({
          error: 'Invalid request body',
          message: 'Provide an array "media" of data URLs',
        });
      }

      // Ensure item exists
      const item = await prisma.inventory.findUnique({ where: { id } });
      if (!item) {
        return res.status(404).json({ error: 'Inventory not found' });
      }

      if (!storageService.isConfigured()) {
        return res.status(500).json({
          error: 'Storage service not configured',
          message: 'Please configure S3 environment variables to upload images',
        });
      }

      const mediaRecords = [];
      for (const dataUrl of media) {
        const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl);
        if (!match) continue;

        const mime = match[1];
        const base64 = match[2];
        const buffer = Buffer.from(base64, 'base64');

        const fileExtension = mime.split('/')[1];
        const result = await storageService.uploadBuffer(buffer, fileExtension, mime);
        mediaRecords.push({ url: result.url, type: mime, inventoryId: id });
      }

      if (mediaRecords.length === 0) {
        return res.status(400).json({ error: 'No valid images provided' });
      }

      await prisma.media.createMany({ data: mediaRecords });

      const updated = await prisma.inventory.findUnique({
        where: { id },
        include: { media: true },
      });
      return res.status(201).json(updated);
    } catch (error) {
      return res.status(500).json({ error: 'Failed to append media', message: error.message });
    }
  });

  // Replace all images on an inventory item
  router.put('/:id/media', async (req, res) => {
    try {
      const { id } = req.params;
      const { media } = req.body ?? {};

      if (!Array.isArray(media)) {
        return res.status(400).json({
          error: 'Invalid request body',
          message: 'Provide an array "media" of data URLs (can be empty to clear all)',
        });
      }

      // Ensure item exists
      const item = await prisma.inventory.findUnique({ where: { id } });
      if (!item) {
        return res.status(404).json({ error: 'Inventory not found' });
      }

      // Remove all current media rows (S3 files not deleted due to no key tracking)
      await prisma.media.deleteMany({ where: { inventoryId: id } });

      if (media.length > 0) {
        if (!storageService.isConfigured()) {
          return res.status(500).json({
            error: 'Storage service not configured',
            message: 'Please configure S3 environment variables to upload images',
          });
        }

        const mediaRecords = [];
        for (const dataUrl of media) {
          const match = /^data:(image\/\w+);base64,(.+)$/.exec(dataUrl);
          if (!match) continue;

          const mime = match[1];
          const base64 = match[2];
          const buffer = Buffer.from(base64, 'base64');

          const fileExtension = mime.split('/')[1];
          const result = await storageService.uploadBuffer(buffer, fileExtension, mime);
          mediaRecords.push({ url: result.url, type: mime, inventoryId: id });
        }

        if (mediaRecords.length > 0) {
          await prisma.media.createMany({ data: mediaRecords });
        }
      }

      const updated = await prisma.inventory.findUnique({
        where: { id },
        include: { media: true },
      });
      return res.json(updated);
    } catch (error) {
      return res.status(500).json({ error: 'Failed to replace media', message: error.message });
    }
  });

  // Delete an inventory item
  router.delete('/:id', async (req, res) => {
    try {
      const { id } = req.params;

      // Check existence first
      const existing = await prisma.inventory.findUnique({
        where: { id },
        include: { media: true },
      });

      if (!existing) {
        return res.status(404).json({ error: 'Inventory not found' });
      }

      // Delete inventory (Media rows will cascade delete via Prisma relation)
      await prisma.inventory.delete({ where: { id } });

      res.status(200).json({ success: true, id });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete inventory', message: error.message });
    }
  });

  // Bulk delete inventory items
  router.delete('/', async (req, res) => {
    try {
      const { ids } = req.body || {};

      if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({
          error: 'Invalid request body',
          message: 'Provide an array of ids in the request body',
          example: { ids: ['id1', 'id2'] },
        });
      }

      // Normalize and dedupe ids
      const uniqueIds = [...new Set(ids.filter(id => typeof id === 'string' && id.trim()))];
      if (uniqueIds.length === 0) {
        return res.status(400).json({ error: 'No valid ids provided' });
      }

      // Find which IDs exist
      const existing = await prisma.inventory.findMany({
        where: { id: { in: uniqueIds } },
        select: { id: true },
      });
      const existingIds = existing.map(i => i.id);
      const notFoundIds = uniqueIds.filter(id => !existingIds.includes(id));

      // Delete existing IDs (Media rows will cascade delete via relation)
      const result = await prisma.inventory.deleteMany({
        where: { id: { in: existingIds } },
      });

      return res.status(200).json({
        success: true,
        deletedCount: result.count,
        notFoundIds,
      });
    } catch (error) {
      return res.status(500).json({ error: 'Failed to bulk delete inventory', message: error.message });
    }
  });

  return router;
};
