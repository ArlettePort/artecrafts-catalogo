import { Product, Category, StoreSettings, Order, CartItem, OrderCustomerInfo } from '../types';
import { api, ApiError } from './api';

const STORAGE_KEY_SETTINGS = 'artecrafts_db_settings_v2';
const STORAGE_KEY_ORDERS = 'artecrafts_db_orders_v2';

// Number that receives customers' WhatsApp orders, in international format without "+" or
// spaces (Ecuador 593 + 0993255330 without its leading 0). Store settings live only in each
// browser's localStorage, so this constant (not the admin settings field) is what customers use.
export const STORE_WHATSAPP_NUMBER = '593993255330';

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'ArteCrafts',
  phone: '+593 99 325 5330',
  whatsappNumber: STORE_WHATSAPP_NUMBER,
  email: 'contacto@artecrafts.com',
  address: 'Av. Artesanos 240, Coyoacán',
  freeShippingThreshold: 45,
  shippingCost: 4.5,
  currency: 'USD',
  currencySymbol: '$',
};

// Older versions kept template or outdated products in the browser: remove those copies.
try {
  localStorage.removeItem('artecrafts_db_products_v2');
  localStorage.removeItem('artecrafts_db_categories_v2');
} catch {
  // storage unavailable
}

type StoreListener = () => void;

class CatalogStoreManager {
  private listeners: Set<StoreListener> = new Set();
  private productsCache: Product[] | null = null;
  private categoriesCache: Category[] | null = null;
  private ordersCache: Order[] | null = null;
  public productsStatus: 'loading' | 'ready' | 'error' = 'loading';

  public subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('Error notifying store listener', err);
      }
    });
  }

  // PRODUCTS
  public async loadProductsFromAPI() {
    if (!this.productsCache) {
      this.productsStatus = 'loading';
      this.notify();
    }
    try {
      this.productsCache = await api.getProducts();
      this.productsStatus = 'ready';
    } catch (error) {
      console.error('Failed to load products from API', error);
      if (!this.productsCache) this.productsStatus = 'error';
    }
    this.notify();
  }

  public getProducts(): Product[] {
    return (this.productsCache || []).map((p) => ({
      ...p,
      mainImage: p.mainImage || (p.images && p.images[0]) || '',
      status: p.status || 'published',
      manageStock: p.manageStock !== undefined ? p.manageStock : true,
      isAvailable: p.manageStock === false ? true : p.stock > 0,
    }));
  }

  // Get only published products for public client catalog
  public getPublicProducts(): Product[] {
    return this.getProducts().filter(
      (p) => p.status === 'published' || !p.status
    );
  }

  public getProductById(id: string): Product | undefined {
    return this.getProducts().find((p) => p.id === id);
  }

  public async createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt' | 'rating' | 'reviewsCount'>): Promise<Product> {
    const mainImage = data.mainImage || (data.images && data.images[0]) || '';
    const images = data.images && data.images.length > 0 ? data.images : [mainImage];

    const newProduct: Omit<Product, 'id'> = {
      ...data,
      mainImage,
      images,
      rating: 5.0,
      reviewsCount: 1,
      manageStock: data.manageStock !== undefined ? data.manageStock : true,
      isAvailable: data.manageStock === false ? true : Number(data.stock) > 0,
      status: data.status || 'published',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      const savedProduct = await api.createProduct(newProduct);
      this.productsCache = [savedProduct, ...this.getProducts()];
      this.notify();
      return savedProduct;
    } catch (error) {
      console.error('Failed to save product:', error);
      this.rejectIfRefused(error);
      throw new Error('No se guardó el producto: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async updateProduct(id: string, updates: Partial<Product>): Promise<Product | null> {
    const products = this.getProducts();
    const index = products.findIndex((p) => p.id === id);
    if (index === -1) return null;

    const existing = products[index];
    const now = new Date().toISOString();

    const mergedImages = updates.images || existing.images || [];
    const mergedMainImage =
      updates.mainImage || (updates.images && updates.images[0]) || existing.mainImage || (mergedImages[0] || '');

    const manageStock =
      updates.manageStock !== undefined ? updates.manageStock : existing.manageStock !== undefined ? existing.manageStock : true;

    const newStock = updates.stock !== undefined ? Number(updates.stock) : existing.stock;
    const isAvailable = manageStock === false ? true : newStock > 0;

    const updatedProduct: Product = {
      ...existing,
      ...updates,
      id: existing.id,
      images: mergedImages.length > 0 ? mergedImages : [mergedMainImage],
      mainImage: mergedMainImage,
      manageStock,
      stock: newStock,
      isAvailable,
      updatedAt: now,
    };

    try {
      await api.updateProduct(id, updatedProduct);
      products[index] = updatedProduct;
      this.productsCache = products;
      this.notify();
      return updatedProduct;
    } catch (error) {
      console.error('Failed to update product:', error);
      this.rejectIfRefused(error);
      throw new Error('No se guardaron los cambios: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async deleteProduct(id: string): Promise<boolean> {
    const products = this.getProducts();
    const filtered = products.filter((p) => p.id !== id);
    if (filtered.length === products.length) return false;

    try {
      await api.deleteProduct(id);
      this.productsCache = filtered;
      this.notify();
      return true;
    } catch (error) {
      console.error('Failed to delete product:', error);
      this.rejectIfRefused(error);
      throw new Error('No se eliminó el producto: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async toggleProductStatus(id: string): Promise<Product | null> {
    const product = this.getProductById(id);
    if (!product) return null;
    const newStatus = product.status === 'published' ? 'hidden' : 'published';
    return this.updateProduct(id, { status: newStatus });
  }

  public async toggleProductFeatured(id: string): Promise<Product | null> {
    const product = this.getProductById(id);
    if (!product) return null;
    return this.updateProduct(id, { isFeatured: !product.isFeatured });
  }

  public async toggleProductNew(id: string): Promise<Product | null> {
    const product = this.getProductById(id);
    if (!product) return null;
    return this.updateProduct(id, { isNew: !product.isNew });
  }

  public async updateStock(id: string, stock: number, manageStock?: boolean): Promise<Product | null> {
    return this.updateProduct(id, {
      stock,
      manageStock: manageStock !== undefined ? manageStock : true,
    });
  }

  // CATEGORIES
  public async loadCategoriesFromAPI() {
    try {
      this.categoriesCache = await api.getCategories();
      this.notify();
    } catch (error) {
      console.error('Failed to load categories from API', error);
    }
  }

  public getCategories(): Category[] {
    return [...(this.categoriesCache || [])];
  }

  public getActiveCategories(): Category[] {
    return this.getCategories().filter((c) => c.status !== 'inactive');
  }

  public async createCategory(data: Omit<Category, 'id' | 'itemCount'> & { id?: string }): Promise<Category> {
    const id = data.id || data.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
    const newCategory: Category = {
      ...data,
      id,
      itemCount: 0,
      status: data.status || 'active',
    };

    try {
      const savedCategory = await api.createCategory(newCategory);
      this.categoriesCache = [...this.getCategories(), savedCategory];
      this.notify();
      return savedCategory;
    } catch (error) {
      console.error('Failed to save category:', error);
      this.rejectIfRefused(error);
      throw new Error('No se guardó la categoría: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async updateCategory(id: string, updates: Partial<Category>): Promise<Category | null> {
    const categories = this.getCategories();
    const index = categories.findIndex((c) => c.id === id);
    if (index === -1) return null;

    const updatedCategory = { ...categories[index], ...updates };

    try {
      await api.updateCategory(id, updatedCategory);
      categories[index] = updatedCategory;
      this.categoriesCache = categories;
      this.notify();
      return updatedCategory;
    } catch (error) {
      console.error('Failed to update category:', error);
      this.rejectIfRefused(error);
      throw new Error('No se guardaron los cambios: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async deleteCategory(id: string): Promise<boolean> {
    const categories = this.getCategories();
    if (id === 'todos') return false; // Protected
    const filtered = categories.filter((c) => c.id !== id);
    if (filtered.length === categories.length) return false;

    try {
      await api.deleteCategory(id);
      this.categoriesCache = filtered;
      this.notify();
      return true;
    } catch (error) {
      console.error('Failed to delete category:', error);
      this.rejectIfRefused(error);
      throw new Error('No se eliminó la categoría: no hay conexión con la base de datos. Inténtalo de nuevo.');
    }
  }

  public async toggleCategoryStatus(id: string): Promise<Category | null> {
    const cat = this.getCategories().find((c) => c.id === id);
    if (!cat) return null;
    return this.updateCategory(id, {
      status: cat.status === 'active' ? 'inactive' : 'active',
    });
  }

  // SETTINGS
  public getSettings(): StoreSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
      if (!raw) return DEFAULT_STORE_SETTINGS;
      return { ...DEFAULT_STORE_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return DEFAULT_STORE_SETTINGS;
    }
  }

  public saveSettings(settings: StoreSettings): void {
    try {
      localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
      this.notify();
    } catch (e) {
      console.error('Failed to save settings', e);
    }
  }

  // ORDERS (only loaded for a logged-in admin; customers' data never reaches visitors)
  public async loadOrdersFromAPI() {
    try {
      const orders = await api.getOrders();
      this.ordersCache = orders;
      this.saveOrdersToStorage(orders);
      this.notify();
    } catch (error) {
      console.error('Failed to load orders from API', error);
    }
  }

  // Remove any orders kept in this browser (on logout, and for visitors who
  // may still have customer data cached from the old public API).
  public clearOrders(): void {
    this.ordersCache = [];
    try {
      localStorage.removeItem(STORAGE_KEY_ORDERS);
    } catch {
      // storage unavailable
    }
    this.notify();
  }

  public getOrders(): Order[] {
    if (this.ordersCache) {
      return this.ordersCache;
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY_ORDERS);
      if (!raw) {
        this.ordersCache = [];
        return [];
      }
      const parsed = JSON.parse(raw) as Order[];
      this.ordersCache = parsed;
      return parsed;
    } catch {
      this.ordersCache = [];
      return [];
    }
  }

  private saveOrdersToStorage(orders: Order[]): void {
    try {
      localStorage.setItem(STORAGE_KEY_ORDERS, JSON.stringify(orders));
    } catch (e) {
      console.error('Failed to save orders to localStorage', e);
    }
  }

  // Server-side errors the user should see as-is (expired session, invalid data),
  // instead of silently "saving locally" a change the server refused.
  private rejectIfRefused(error: unknown): void {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      throw new Error(
        error.status === 401
          ? 'Tu sesión expiró. Cierra sesión y vuelve a entrar.'
          : error.message
      );
    }
  }

  // Sends only product ids and quantities: the server looks up real prices and computes the total.
  // The order is not stored in this browser; the admin panel reads it from the server.
  public async createOrder(data: {
    orderNumber: string;
    customer: OrderCustomerInfo;
    items: CartItem[];
    total: number;
    notes?: string;
  }): Promise<Order> {
    try {
      return await api.createOrder({
        orderNumber: data.orderNumber,
        customer: data.customer,
        items: data.items.map((item) => ({
          product: { id: item.product.id },
          quantity: item.quantity,
          selectedVariant: item.selectedVariant,
        })),
      });
    } catch (error) {
      console.error('Failed to save order to API:', error);
      this.rejectIfRefused(error);
      throw new Error('No se pudo registrar el pedido en el servidor. Inténtalo de nuevo.');
    }
  }

  public async updateOrderStatus(orderId: string, status: Order['status']): Promise<Order | null> {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => o.id === orderId);
    if (index === -1) return null;

    const now = new Date().toISOString();
    const updatedOrder = {
      ...orders[index],
      status,
      updatedAt: now,
    };

    try {
      // Try to update in API first (MongoDB)
      await api.updateOrder(orderId, updatedOrder);
      orders[index] = updatedOrder;
      this.saveOrdersToStorage(orders);
      this.ordersCache = orders;
      this.notify();
      return updatedOrder;
    } catch (error) {
      console.error('Failed to update order in API, updating localStorage:', error);
      this.rejectIfRefused(error);
      // Fallback to localStorage
      orders[index] = updatedOrder;
      this.saveOrdersToStorage(orders);
      this.ordersCache = orders;
      this.notify();
      throw new Error('Pedido actualizado localmente, pero no se sincronizó con la base de datos. Verifica tu conexión a MongoDB.');
    }
  }

  public async deleteOrder(orderId: string): Promise<boolean> {
    const orders = this.getOrders();
    const filtered = orders.filter((o) => o.id !== orderId);
    if (filtered.length === orders.length) return false;

    try {
      // Try to delete from API first (MongoDB)
      await api.deleteOrder(orderId);
      this.saveOrdersToStorage(filtered);
      this.ordersCache = filtered;
      this.notify();
      return true;
    } catch (error) {
      console.error('Failed to delete order from API, updating localStorage:', error);
      this.rejectIfRefused(error);
      // Fallback to localStorage
      this.saveOrdersToStorage(filtered);
      this.ordersCache = filtered;
      this.notify();
      throw new Error('Pedido eliminado localmente, pero no se sincronizó con la base de datos. Verifica tu conexión a MongoDB.');
    }
  }

  public subscribeOrders(cb: (orders: Order[]) => void): () => void {
    const handler = () => cb(this.getOrders());
    return this.subscribe(handler);
  }

  // Aliases for convenience
  public addProduct = this.createProduct.bind(this);
  public addCategory = this.createCategory.bind(this);
  public toggleStatus = this.toggleProductStatus.bind(this);
  public toggleFeatured = this.toggleProductFeatured.bind(this);
  public toggleNew = this.toggleProductNew.bind(this);
  public updateSettings = this.saveSettings.bind(this);

  public subscribeProducts(cb: (products: Product[]) => void): () => void {
    const handler = () => cb(this.getProducts());
    return this.subscribe(handler);
  }

  public subscribeCategories(cb: (categories: Category[]) => void): () => void {
    const handler = () => cb(this.getCategories());
    return this.subscribe(handler);
  }

  public subscribeSettings(cb: (settings: StoreSettings) => void): () => void {
    const handler = () => cb(this.getSettings());
    return this.subscribe(handler);
  }
}

export const catalogStore = new CatalogStoreManager();
export const CatalogStore = catalogStore;
export default catalogStore;
