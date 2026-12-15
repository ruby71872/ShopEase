export const ORDER_STATUSES = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
  'Cancelled',
];

export const CANCELLABLE_STATUSES = ['Pending', 'Confirmed', 'Processing'];

export const ONLINE_PAYMENT_METHODS = [];

export const OFFLINE_PAYMENT_METHODS = ['COD'];

export const ALL_PAYMENT_METHODS = [
  ...ONLINE_PAYMENT_METHODS,
  ...OFFLINE_PAYMENT_METHODS,
];

export const UPI_SUBMETHODS = [];

export const PAYMENT_METHOD_LABELS = {
  COD: 'Cash on Delivery',
};

export const PAYMENT_STATUSES = [
  'CREATED',
  'PENDING',
  'SUCCESS',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'COD_PENDING',
  'UNPAID',
];

export const RETRYABLE_PAYMENT_STATUSES = [
  'CREATED',
  'PENDING',
  'FAILED',
  'CANCELLED',
];

export const FREE_SHIPPING_THRESHOLD = 999;
export const STANDARD_SHIPPING_CHARGE = 79;
export const LOW_STOCK_THRESHOLD = 10;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];

export const MAX_UPLOAD_SIZE_BYTES = 2 * 1024 * 1024;
