import { body, validationResult } from 'express-validator';
import { ALL_PAYMENT_METHODS } from '../config/constants.js';

const EMAIL_NORM_OPTIONS = {
  gmail_remove_dots: false,
  gmail_remove_subaddress: false,
  outlookdotcom_remove_subaddress: false,
  yahoo_remove_subaddress: false,
  icloud_remove_subaddress: false,
};

export function handleValidationErrors(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formatted = errors.array().map((e) => ({ field: e.path, message: e.msg }));
    return res.status(400).json({
      error: formatted[0].message,
      errors: formatted,
    });
  }
  next();
}

export const registerValidation = [
  body('full_name')
    .trim()
    .notEmpty().withMessage('Full name is required.')
    .matches(/^[A-Za-z\s]{2,80}$/).withMessage('Full name must contain only alphabetic characters and spaces (2–80 characters).'),
  body('email')
    .trim()
    .notEmpty().withMessage('Email address is required.')
    .isEmail().withMessage('Please provide a valid email address.')
    .normalizeEmail(EMAIL_NORM_OPTIONS),
  body('phone')
    .trim()
    .notEmpty().withMessage('Phone number is required.')
    .matches(/^[0-9+\-\s()]{7,18}$/).withMessage('Please enter a valid phone number.')
    .custom((val) => {
      const digits = val.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        throw new Error('Phone number must contain between 10 and 15 digits.');
      }
      return true;
    }),
  body('password')
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters long.')
    .matches(/[A-Z]/).withMessage('Password must include at least one uppercase letter.')
    .matches(/[a-z]/).withMessage('Password must include at least one lowercase letter.')
    .matches(/[0-9]/).withMessage('Password must include at least one number.'),
  body('confirm_password')
    .custom((val, { req }) => {
      if (val !== req.body.password) {
        throw new Error('Confirm password does not match password.');
      }
      return true;
    }),
];

export const loginValidation = [
  body('email').trim().isEmail().withMessage('Valid email address is required.').normalizeEmail(EMAIL_NORM_OPTIONS),
  body('password').notEmpty().withMessage('Password is required.'),
];

export const profileValidation = [
  body('full_name')
    .trim()
    .notEmpty().withMessage('Full name is required.')
    .matches(/^[A-Za-z\s]{2,80}$/).withMessage('Full name must contain only alphabetic characters and spaces.'),
  body('email')
    .trim()
    .isEmail().withMessage('Valid email address is required.')
    .normalizeEmail(EMAIL_NORM_OPTIONS),
  body('phone')
    .trim()
    .matches(/^[0-9+\-\s()]{7,18}$/).withMessage('Valid phone number is required.')
    .custom((val) => {
      const digits = val.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        throw new Error('Phone number must contain 10 to 15 digits.');
      }
      return true;
    }),
];

export const passwordChangeValidation = [
  body('current_password').notEmpty().withMessage('Current password is required.'),
  body('new_password')
    .isLength({ min: 8 }).withMessage('New password must be at least 8 characters long.')
    .matches(/[A-Z]/).withMessage('New password must include at least one uppercase letter.')
    .matches(/[a-z]/).withMessage('New password must include at least one lowercase letter.')
    .matches(/[0-9]/).withMessage('New password must include at least one number.'),
  body('confirm_password').custom((val, { req }) => {
    if (val !== req.body.new_password) {
      throw new Error('Confirm password does not match new password.');
    }
    return true;
  }),
];

export const addressValidation = [
  body('label').optional().trim().isLength({ min: 1, max: 30 }).withMessage('Address label max 30 characters.'),
  body('full_name')
    .trim()
    .matches(/^[A-Za-z\s]{2,80}$/).withMessage('Recipient name must contain only letters and spaces.'),
  body('phone')
    .trim()
    .custom((val) => {
      const digits = val.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        throw new Error('Phone number must contain 10 to 15 digits.');
      }
      return true;
    }),
  body('address_line').trim().isLength({ min: 5, max: 250 }).withMessage('Street address must be 5–250 characters.'),
  body('city').trim().isLength({ min: 2, max: 80 }).withMessage('City is required.'),
  body('state').trim().isLength({ min: 2, max: 80 }).withMessage('State is required.'),
  body('pin_code').trim().matches(/^[0-9]{4,10}$/).withMessage('PIN / Postal code must be 4–10 digits.'),
];

export const checkoutValidation = [
  body('existing_order_id')
    .optional({ values: 'falsy' })
    .isInt({ min: 1 }).withMessage('Invalid existing order ID.'),
  body('customer_name')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .matches(/^[A-Za-z\s]{2,80}$/).withMessage('Full name must contain only letters and spaces.'),
  body('customer_email')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .isEmail().withMessage('Valid email address is required.')
    .normalizeEmail(EMAIL_NORM_OPTIONS),
  body('customer_phone')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .custom((val) => {
      const digits = val.replace(/\D/g, '');
      if (digits.length < 10 || digits.length > 15) {
        throw new Error('Phone number must contain 10 to 15 digits.');
      }
      return true;
    }),
  body('shipping_address')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .isLength({ min: 5, max: 250 }).withMessage('Complete delivery address is required.'),
  body('city')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .isLength({ min: 2, max: 80 }).withMessage('City is required.'),
  body('state')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .isLength({ min: 2, max: 80 }).withMessage('State is required.'),
  body('pin_code')
    .if(body('existing_order_id').isEmpty())
    .trim()
    .matches(/^[0-9]{4,10}$/).withMessage('Valid 4–10 digit PIN code is required.'),
  body('payment_method')
    .isIn(ALL_PAYMENT_METHODS)
    .withMessage('Please select a valid payment method.'),
  body('payment_submethod')
    .optional({ values: 'falsy' })
    .trim()
    .isLength({ max: 60 }).withMessage('Invalid payment sub-method.'),
];

export const productValidation = [
  body('name').trim().isLength({ min: 2, max: 140 }).withMessage('Product name must be 2–140 characters.'),
  body('description').trim().isLength({ min: 10, max: 3000 }).withMessage('Description must be at least 10 characters.'),
  body('price').isFloat({ min: 1 }).withMessage('Price must be greater than 0.'),
  body('discount_price')
    .optional({ values: 'falsy' })
    .isFloat({ min: 0 }).withMessage('Discount price must be 0 or greater.')
    .custom((val, { req }) => {
      if (val !== '' && val !== null && val !== undefined && Number(val) >= Number(req.body.price)) {
        throw new Error('Discount price must be lower than the regular price.');
      }
      return true;
    }),
  body('category_id').isInt({ min: 1 }).withMessage('Valid category is required.'),
  body('stock_quantity').isInt({ min: 0 }).withMessage('Stock quantity cannot be negative.'),
  body('brand').trim().isLength({ min: 1, max: 80 }).withMessage('Brand is required.'),
  body('sku').trim().isLength({ min: 2, max: 60 }).withMessage('SKU is required.'),
  body('rating').optional({ values: 'falsy' }).isFloat({ min: 0, max: 5 }).withMessage('Rating must be between 0 and 5.'),
];
