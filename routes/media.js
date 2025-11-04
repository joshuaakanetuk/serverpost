const express = require('express');
const router = express.Router();

module.exports = (prisma) => {
  // Delete a single media by id
  router.delete('/:mediaId', async (req, res) => {
    try {
      const { mediaId } = req.params;

      const media = await prisma.media.findUnique({ where: { id: mediaId } });
      if (!media) {
        return res.status(404).json({ error: 'Media not found' });
      }

      // Delete media row (S3 file not deleted as key is not tracked)
      await prisma.media.delete({ where: { id: mediaId } });

      return res.status(200).json({ success: true, id: mediaId });
    } catch (error) {
      return res.status(500).json({ error: 'Failed to delete media', message: error.message });
    }
  });

  return router;
};
