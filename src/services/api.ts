const getApiUrl = () => {
  if (typeof window === 'undefined') return 'http://localhost:3000';
  const hostname = window.location.hostname;
  const isDev = hostname === 'localhost' || hostname === '127.0.0.1';
  return isDev ? 'http://localhost:3000' : window.location.origin;
};

const API_URL = getApiUrl();
export const AUTH_TOKEN_KEY = 'auth_token';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function getToken(): string {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

async function request(path: string, options: { method?: string; body?: unknown; keepalive?: boolean } = {}) {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    keepalive: options.keepalive,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      // response had no JSON body
    }
    throw new ApiError(response.status, message);
  }
  return response.json();
}

// Photo links come without a domain; in local development the API runs on another port.
const absolutePhoto = (url: string) => (url?.startsWith('/api/image') ? `${API_URL}${url}` : url);

const withId = (path: string, id: string) => `${path}?id=${encodeURIComponent(id)}`;

export const api = {
  // Products (the server only returns hidden/draft products when an admin token is sent)
  async getProducts(filters?: { category?: string; featured?: boolean }) {
    const params = new URLSearchParams();
    if (filters?.category && filters.category !== 'all') params.append('category', filters.category);
    if (filters?.featured) params.append('featured', 'true');
    const products: any[] = await request(`/api/products?${params}`);
    return products.map((p) => ({
      ...p,
      images: p.images?.map(absolutePhoto),
      mainImage: absolutePhoto(p.mainImage),
    }));
  },
  createProduct: (product: any) => request('/api/products', { method: 'POST', body: product }),
  updateProduct: (id: string, product: any) =>
    request(withId('/api/products', id), { method: 'PUT', body: product }),
  deleteProduct: (id: string) => request(withId('/api/products', id), { method: 'DELETE' }),

  // Categories
  getCategories: () => request('/api/categories'),
  createCategory: (category: any) => request('/api/categories', { method: 'POST', body: category }),
  updateCategory: (id: string, category: any) =>
    request(withId('/api/categories', id), { method: 'PUT', body: category }),
  deleteCategory: (id: string) => request(withId('/api/categories', id), { method: 'DELETE' }),

  // Orders (creating is public; reading and changing require an admin token)
  getOrders: () => request('/api/orders'),
  // keepalive: the order still arrives if WhatsApp replaces this page right after sending it.
  createOrder: (order: any) => request('/api/orders', { method: 'POST', body: order, keepalive: true }),
  updateOrder: (id: string, order: any) =>
    request(withId('/api/orders', id), { method: 'PUT', body: order }),
  deleteOrder: (id: string) => request(withId('/api/orders', id), { method: 'DELETE' }),

  // Store settings (reading is public; changing requires an admin token)
  getSettings: () => request('/api/settings'),
  updateSettings: (settings: any) => request('/api/settings', { method: 'PUT', body: settings }),

  // Auth
  login: (email: string, password: string) =>
    request('/api/auth', { method: 'POST', body: { email, password } }),
};
