// Store settings the admin can change. Shared by the API and the website, so both charge the same shipping.
export const DEFAULT_SETTINGS = {
  whatsappNumber: '593993255330', // international format, digits only
  shippingCost: 4.5,
  freeShippingThreshold: 45,
};

const round2 = (n) => Math.round(n * 100) / 100;

export const shippingFor = (subtotal, settings) =>
  round2(subtotal) >= settings.freeShippingThreshold ? 0 : settings.shippingCost;

export async function readSettings(db) {
  const { _id, ...saved } = (await db.collection('settings').findOne({ _id: 'store' })) || {};
  return { ...DEFAULT_SETTINGS, ...saved };
}

// Returns clean settings, or { error } with a message for the admin.
export function parseSettings(body) {
  // Accepts "+593 99 325 5330" and the local form "099 325 5330" (Ecuador).
  const whatsappNumber = String(body?.whatsappNumber ?? '')
    .replace(/[\s()+-]/g, '')
    .replace(/^0(?=\d{9}$)/, '593')
    .replace(/^5930/, '593');
  if (!/^[1-9]\d{9,14}$/.test(whatsappNumber) || (whatsappNumber.startsWith('593') && whatsappNumber.length !== 12)) {
    return { error: 'El número de WhatsApp no es válido. Ejemplo: +593 99 325 5330' };
  }
  const { shippingCost, freeShippingThreshold } = body;
  if (![shippingCost, freeShippingThreshold].every((n) => Number.isFinite(n) && n >= 0 && n <= 10000)) {
    return { error: 'El costo de envío y el monto para envío gratis deben ser números de 0 en adelante.' };
  }
  return {
    whatsappNumber,
    shippingCost: round2(shippingCost),
    freeShippingThreshold: round2(freeShippingThreshold),
  };
}
