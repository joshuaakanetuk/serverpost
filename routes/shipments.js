const express = require('express');
const router = express.Router();

module.exports = (prisma) => {
  // Get all shipments
  router.get('/', async (req, res) => {
    try {
      const shipments = await prisma.shipment.findMany({
        orderBy: {
          createdAt: 'desc'
        }
      });

      // Transform data to match frontend interface
      const formattedShipments = shipments.map(shipment => ({
        id: shipment.id,
        orderId: shipment.orderId,
        carrier: shipment.carrier,
        trackingNumber: shipment.trackingNumber,
        status: shipment.status,
        shippedDate: shipment.shippedDate,
        estimatedDelivery: shipment.estimatedDelivery,
        recipient: {
          name: shipment.recipientName,
          address: shipment.recipientAddress,
          city: shipment.recipientCity,
          state: shipment.recipientState,
          zip: shipment.recipientZip
        }
      }));

      res.json(formattedShipments);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch shipments', message: error.message });
    }
  });

  // Get a single shipment
  router.get('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const shipment = await prisma.shipment.findUnique({
        where: { id }
      });

      if (!shipment) {
        return res.status(404).json({ error: 'Shipment not found' });
      }

      // Transform data to match frontend interface
      const formattedShipment = {
        id: shipment.id,
        orderId: shipment.orderId,
        carrier: shipment.carrier,
        trackingNumber: shipment.trackingNumber,
        status: shipment.status,
        shippedDate: shipment.shippedDate,
        estimatedDelivery: shipment.estimatedDelivery,
        recipient: {
          name: shipment.recipientName,
          address: shipment.recipientAddress,
          city: shipment.recipientCity,
          state: shipment.recipientState,
          zip: shipment.recipientZip
        }
      };

      res.json(formattedShipment);
    } catch (error) {
      res.status(500).json({ error: 'Failed to fetch shipment', message: error.message });
    }
  });

  // Create a new shipment
  router.post('/', async (req, res) => {
    try {
      const {
        orderId,
        carrier,
        trackingNumber,
        status,
        shippedDate,
        estimatedDelivery,
        recipient
      } = req.body;

      // Validate required fields
      if (!orderId || !carrier || !trackingNumber || !recipient) {
        return res.status(400).json({
          error: 'Missing required fields',
          required: ['orderId', 'carrier', 'trackingNumber', 'recipient']
        });
      }

      if (!recipient.name || !recipient.address || !recipient.city || !recipient.state || !recipient.zip) {
        return res.status(400).json({
          error: 'Missing required recipient fields',
          required: ['recipient.name', 'recipient.address', 'recipient.city', 'recipient.state', 'recipient.zip']
        });
      }

      // Create shipment
      const shipment = await prisma.shipment.create({
        data: {
          orderId,
          carrier,
          trackingNumber,
          status: status || 'pending',
          shippedDate: shippedDate ? new Date(shippedDate) : null,
          estimatedDelivery: estimatedDelivery ? new Date(estimatedDelivery) : null,
          recipientName: recipient.name,
          recipientAddress: recipient.address,
          recipientCity: recipient.city,
          recipientState: recipient.state,
          recipientZip: recipient.zip
        }
      });

      // Transform data to match frontend interface
      const formattedShipment = {
        id: shipment.id,
        orderId: shipment.orderId,
        carrier: shipment.carrier,
        trackingNumber: shipment.trackingNumber,
        status: shipment.status,
        shippedDate: shipment.shippedDate,
        estimatedDelivery: shipment.estimatedDelivery,
        recipient: {
          name: shipment.recipientName,
          address: shipment.recipientAddress,
          city: shipment.recipientCity,
          state: shipment.recipientState,
          zip: shipment.recipientZip
        }
      };

      res.status(201).json(formattedShipment);
    } catch (error) {
      res.status(500).json({ error: 'Failed to create shipment', message: error.message });
    }
  });

  // Update a shipment
  router.put('/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const {
        orderId,
        carrier,
        trackingNumber,
        status,
        shippedDate,
        estimatedDelivery,
        recipient
      } = req.body ?? {};

      // Check existence
      const existing = await prisma.shipment.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Shipment not found' });
      }

      // Build update payload
      const data = {};
      if (orderId !== undefined) data.orderId = orderId;
      if (carrier !== undefined) data.carrier = carrier;
      if (trackingNumber !== undefined) data.trackingNumber = trackingNumber;
      if (status !== undefined) data.status = status;
      if (shippedDate !== undefined) data.shippedDate = shippedDate ? new Date(shippedDate) : null;
      if (estimatedDelivery !== undefined) data.estimatedDelivery = estimatedDelivery ? new Date(estimatedDelivery) : null;

      if (recipient) {
        if (recipient.name !== undefined) data.recipientName = recipient.name;
        if (recipient.address !== undefined) data.recipientAddress = recipient.address;
        if (recipient.city !== undefined) data.recipientCity = recipient.city;
        if (recipient.state !== undefined) data.recipientState = recipient.state;
        if (recipient.zip !== undefined) data.recipientZip = recipient.zip;
      }

      const updated = await prisma.shipment.update({
        where: { id },
        data
      });

      // Transform data to match frontend interface
      const formattedShipment = {
        id: updated.id,
        orderId: updated.orderId,
        carrier: updated.carrier,
        trackingNumber: updated.trackingNumber,
        status: updated.status,
        shippedDate: updated.shippedDate,
        estimatedDelivery: updated.estimatedDelivery,
        recipient: {
          name: updated.recipientName,
          address: updated.recipientAddress,
          city: updated.recipientCity,
          state: updated.recipientState,
          zip: updated.recipientZip
        }
      };

      return res.json(formattedShipment);
    } catch (error) {
      return res.status(500).json({ error: 'Failed to update shipment', message: error.message });
    }
  });

  // Delete a shipment
  router.delete('/:id', async (req, res) => {
    try {
      const { id } = req.params;

      const existing = await prisma.shipment.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({ error: 'Shipment not found' });
      }

      await prisma.shipment.delete({ where: { id } });

      res.status(200).json({ success: true, id });
    } catch (error) {
      res.status(500).json({ error: 'Failed to delete shipment', message: error.message });
    }
  });

  return router;
};
