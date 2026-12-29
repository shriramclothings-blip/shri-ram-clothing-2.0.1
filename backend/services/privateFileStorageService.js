'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const { cloudinary } = require('../config/cloudinary');

// Strictly OUTSIDE backend/uploads/ and backend/public/ so it is NEVER served statically!
const PRIVATE_STORAGE_ROOT = path.join(__dirname, '..', 'private_storage', 'pfc');
const CHUNKS_ROOT = path.join(__dirname, '..', 'private_storage', 'pfc_chunks');

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function isCloudinaryConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function resolveProvider(preference = 'auto') {
  if (preference === 'local_private') return 'local_private';
  if (preference === 'cloudinary_private') {
    return isCloudinaryConfigured() ? 'cloudinary_private' : 'local_private';
  }
  return isCloudinaryConfigured() ? 'cloudinary_private' : 'local_private';
}

function getSafeLocalPath(storageKey) {
  const cleanKey = String(storageKey || '').replace(/^[/\\]+/, '');
  const resolved = path.resolve(PRIVATE_STORAGE_ROOT, cleanKey);
  const rootResolved = path.resolve(PRIVATE_STORAGE_ROOT);
  if (!resolved.startsWith(rootResolved + path.sep)) {
    throw new Error('Invalid private storage path traversal attempt.');
  }
  return resolved;
}

function getChunkDir(uploadId) {
  const cleanId = String(uploadId || '').replace(/[^a-zA-Z0-9-]/g, '');
  if (!cleanId) throw new Error('Invalid chunk upload ID');
  const dir = path.join(CHUNKS_ROOT, cleanId);
  ensureDir(dir);
  return dir;
}

function uploadBufferToCloudinaryPrivate({ buffer, requestId, extension, category }) {
  return new Promise((resolve, reject) => {
    const resourceType = category === 'video' ? 'video' : category === 'image' && extension !== 'heic' ? 'image' : 'raw';
    const uid = `${Date.now()}_${crypto.randomBytes(10).toString('hex')}`;
    const publicId = resourceType === 'raw'
      ? `shriram-clothings/private-files/${requestId}/${uid}.${extension}`
      : `shriram-clothings/private-files/${requestId}/${uid}`;

    const stream = cloudinary.uploader.upload_stream(
      {
        public_id: publicId,
        resource_type: resourceType,
        type: 'authenticated', // NEVER publicly accessible without signature!
        access_mode: 'authenticated',
        overwrite: false,
        invalidate: false,
        use_filename: false,
        unique_filename: false,
      },
      (err, result) => {
        if (err) return reject(err);
        resolve({
          storage_provider: 'cloudinary_private',
          storage_key: result.public_id,
          stored_filename: `${uid}.${extension}`,
          storage_resource_type: result.resource_type || resourceType,
          storage_format: result.format || extension,
          storage_version: String(result.version || ''),
        });
      }
    );

    stream.on('error', reject);
    stream.end(buffer);
  });
}

function saveBufferToLocalPrivate({ buffer, requestId, extension }) {
  const reqDir = path.join(PRIVATE_STORAGE_ROOT, String(requestId).replace(/[^a-zA-Z0-9-]/g, ''));
  ensureDir(reqDir);
  const storedFilename = `${Date.now()}_${crypto.randomBytes(10).toString('hex')}.${extension}`;
  const storageKey = `${String(requestId).replace(/[^a-zA-Z0-9-]/g, '')}/${storedFilename}`;
  const fullPath = getSafeLocalPath(storageKey);
  fs.writeFileSync(fullPath, buffer, { mode: 0o600 });
  return {
    storage_provider: 'local_private',
    storage_key: storageKey,
    stored_filename: storedFilename,
    storage_resource_type: 'file',
    storage_format: extension,
    storage_version: '1',
  };
}

/**
 * Stores a validated file buffer in private object storage (Cloudinary authenticated or private disk).
 */
async function storePrivateFile({ buffer, requestId, extension, category, preference = 'auto' }) {
  const provider = resolveProvider(preference);
  if (provider === 'cloudinary_private') {
    try {
      return await uploadBufferToCloudinaryPrivate({ buffer, requestId, extension, category });
    } catch (err) {
      console.warn('[PFC Storage] Cloudinary private upload failed, falling back to local_private:', err.message);
      return saveBufferToLocalPrivate({ buffer, requestId, extension });
    }
  }
  return saveBufferToLocalPrivate({ buffer, requestId, extension });
}

/**
 * Generates a temporary signed Cloudinary URL for authenticated assets.
 * Only used server-side to stream content through our verified endpoint.
 */
function getCloudinarySignedFetchUrl(fileRecord, ttlSeconds = 120) {
  const expiresAt = Math.floor(Date.now() / 1000) + Math.max(30, ttlSeconds);
  const rType = fileRecord.storage_resource_type || 'raw';
  const ext = fileRecord.storage_format || fileRecord.file_extension || '';
  const fmt = rType === 'raw' && String(fileRecord.storage_key || '').endsWith(`.${ext}`) ? '' : ext;
  return cloudinary.utils.private_download_url(
    fileRecord.storage_key,
    fmt,
    {
      resource_type: rType,
      type: 'authenticated',
      expires_at: expiresAt,
    }
  );
}

/**
 * Retrieves raw file bytes from private storage (for signed streaming & ZIP export).
 */
async function readPrivateFileBuffer(fileRecord) {
  if (fileRecord.storage_provider === 'local_private') {
    const fullPath = getSafeLocalPath(fileRecord.storage_key);
    if (!fs.existsSync(fullPath)) {
      throw Object.assign(new Error('Stored file not found in private storage.'), { status: 404 });
    }
    return fs.readFileSync(fullPath);
  }

  if (fileRecord.storage_provider === 'cloudinary_private') {
    const signedUrl = getCloudinarySignedFetchUrl(fileRecord, 120);
    const resp = await axios.get(signedUrl, { responseType: 'arraybuffer', timeout: 60000 });
    return Buffer.from(resp.data);
  }

  throw Object.assign(new Error('Unsupported storage provider.'), { status: 500 });
}

/**
 * Permanently deletes a stored object from private storage.
 */
async function deletePrivateFileObject(fileRecord) {
  if (!fileRecord) return;
  if (fileRecord.storage_provider === 'local_private') {
    try {
      const fullPath = getSafeLocalPath(fileRecord.storage_key);
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch (err) {
      console.warn('[PFC Storage] Local delete warning:', err.message);
    }
    return;
  }

  if (fileRecord.storage_provider === 'cloudinary_private') {
    try {
      await cloudinary.uploader.destroy(fileRecord.storage_key, {
        resource_type: fileRecord.storage_resource_type || 'raw',
        type: 'authenticated',
        invalidate: true,
      });
    } catch (err) {
      console.warn('[PFC Storage] Cloudinary delete warning:', err.message);
    }
  }
}

function getStorageStatus() {
  ensureDir(PRIVATE_STORAGE_ROOT);
  return {
    cloudinary_configured: isCloudinaryConfigured(),
    active_default_provider: resolveProvider('auto'),
    local_private_root_exists: fs.existsSync(PRIVATE_STORAGE_ROOT),
    clamav_configured: Boolean(process.env.CLAMAV_HOST),
  };
}

module.exports = {
  PRIVATE_STORAGE_ROOT,
  CHUNKS_ROOT,
  isCloudinaryConfigured,
  resolveProvider,
  getSafeLocalPath,
  getChunkDir,
  storePrivateFile,
  readPrivateFileBuffer,
  deletePrivateFileObject,
  getStorageStatus,
};
