import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_UPLOAD_SIZE_BYTES } from '../config/constants.js';

const useSupabaseStorage = Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
const uploadDir = process.env.UPLOAD_DIR
  ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
  : path.resolve(process.cwd(), 'public/uploads');
if (!useSupabaseStorage && !fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.webp';
    cb(null, `product-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp'].includes(ext) || !ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    return cb(new Error('Only JPG, JPEG, PNG, and WEBP images up to 2MB are allowed.'));
  }
  cb(null, true);
}

export const uploadProductImage = multer({
  storage: useSupabaseStorage ? multer.memoryStorage() : diskStorage,
  fileFilter,
  limits: { fileSize: MAX_UPLOAD_SIZE_BYTES, files: 1 },
});

// Upload an admin-selected image to Supabase Storage in production; retain local
// disk uploads for local development. Returns the URL saved in products.image_url.
export async function persistProductImage(file) {
  if (!file) return null;
  if (!useSupabaseStorage) return `/uploads/${file.filename}`;

  const { createClient } = await import('@supabase/supabase-js');
  const client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const bucket = process.env.SUPABASE_STORAGE_BUCKET || 'shopease-products';
  const ext = path.extname(file.originalname).toLowerCase();
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.webp';
  const objectPath = `products/${Date.now()}-${crypto.randomBytes(8).toString('hex')}${safeExt}`;
  const { error } = await client.storage.from(bucket).upload(objectPath, file.buffer, {
    contentType: file.mimetype,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new Error(`Supabase image upload failed: ${error.message}`);
  const { data } = client.storage.from(bucket).getPublicUrl(objectPath);
  return data.publicUrl;
}
