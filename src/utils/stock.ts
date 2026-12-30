import { Product } from '../types';

// Most units a customer can order. Made-to-order products have no stock limit; api/orders.js accepts up to 99.
export const maxQuantity = (product: Product) =>
  product.manageStock === false ? 99 : Math.min(99, product.stock);
