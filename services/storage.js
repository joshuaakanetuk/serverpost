const { S3Client, PutObjectCommand } = require('@aws-sdk/client-s3');
const { v4: uuidv4 } = require('uuid');

class StorageService {
  constructor() {
    this.client = null;
    this.bucketName = process.env.S3_BUCKET_NAME;
    this.publicUrl = process.env.S3_PUBLIC_URL;
    
    // Only initialize if credentials are provided
    if (this.isConfigured()) {
      this.client = new S3Client({
        region: process.env.S3_REGION || 'auto',
        endpoint: process.env.S3_ENDPOINT,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY_ID,
          secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
        },
      });
    }
  }

  isConfigured() {
    return !!(
      process.env.S3_ENDPOINT &&
      process.env.S3_ACCESS_KEY_ID &&
      process.env.S3_SECRET_ACCESS_KEY &&
      process.env.S3_BUCKET_NAME
    );
  }

  /**
   * Upload a file to S3-compatible storage
   * @param {Buffer|string} fileData - File buffer or base64 string
   * @param {string} fileName - Original file name
   * @param {string} mimeType - MIME type of the file
   * @returns {Promise<{url: string, key: string}>}
   */
  async uploadFile(fileData, fileName, mimeType = 'application/octet-stream') {
    if (!this.isConfigured()) {
      throw new Error('Storage service is not configured. Please set S3 environment variables.');
    }

    // Convert base64 to buffer if needed
    let buffer = fileData;
    if (typeof fileData === 'string') {
      // Remove data URL prefix if present (e.g., "data:image/png;base64,")
      const base64Data = fileData.replace(/^data:.*?;base64,/, '');
      buffer = Buffer.from(base64Data, 'base64');
    }

    // Ensure buffer is a proper Buffer instance
    if (!Buffer.isBuffer(buffer)) {
      throw new Error('File data must be a Buffer or base64 string');
    }

    // Generate unique file key
    const fileExtension = fileName.split('.').pop();
    const uniqueKey = `${uuidv4()}.${fileExtension}`;
    const key = `uploads/${uniqueKey}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      ContentLength: buffer.length, // Explicitly set content length to avoid warning
    });

    await this.client.send(command);

    // Construct public URL
    const url = this.publicUrl 
      ? `${this.publicUrl}/${key}`
      : `${process.env.S3_ENDPOINT}/${this.bucketName}/${key}`;

    return { url, key };
  }

  /**
   * Upload a buffer directly to S3
   * @param {Buffer} buffer - File buffer
   * @param {string} fileExtension - File extension (e.g., 'jpg', 'png')
   * @param {string} mimeType - MIME type of the file
   * @returns {Promise<{url: string, key: string}>}
   */
  async uploadBuffer(buffer, fileExtension, mimeType = 'application/octet-stream') {
    if (!this.isConfigured()) {
      throw new Error('Storage service is not configured. Please set S3 environment variables.');
    }

    if (!Buffer.isBuffer(buffer)) {
      throw new Error('First argument must be a Buffer');
    }

    // Generate unique file key
    const uniqueKey = `${uuidv4()}.${fileExtension}`;
    const key = `uploads/${uniqueKey}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: buffer,
      ContentType: mimeType,
      ContentLength: buffer.length,
    });

    await this.client.send(command);

    // Construct public URL
    const url = this.publicUrl 
      ? `${this.publicUrl}/${key}`
      : `${process.env.S3_ENDPOINT}/${this.bucketName}/${key}`;

    return { url, key };
  }

  /**
   * Upload multiple files
   * @param {Array<{data: Buffer|string, fileName: string, mimeType: string}>} files
   * @returns {Promise<Array<{url: string, key: string}>>}
   */
  async uploadFiles(files) {
    if (!this.isConfigured()) {
      throw new Error('Storage service is not configured. Please set S3 environment variables.');
    }

    const uploadPromises = files.map(file => 
      this.uploadFile(file.data, file.fileName, file.mimeType)
    );

    return Promise.all(uploadPromises);
  }
}

// Export singleton instance
module.exports = new StorageService();
