import React, { useState } from 'react';
import { RotateCcw, Download, ShieldCheck, Save, Store } from 'lucide-react';
import { AdminUser, Product, StoreSettings } from '../../types';
import { api } from '../../services/api';

interface AdminSettingsProps {
  settings: StoreSettings | null;
  onSaveSettings: (settings: StoreSettings) => Promise<void>;
  currentUser: AdminUser;
  products: Product[];
}

const StoreSettingsForm: React.FC<{
  settings: StoreSettings;
  onSave: (settings: StoreSettings) => Promise<void>;
}> = ({ settings, onSave }) => {
  const [whatsappNumber, setWhatsappNumber] = useState(`+${settings.whatsappNumber}`);
  const [shippingCost, setShippingCost] = useState(String(settings.shippingCost));
  const [freeShippingThreshold, setFreeShippingThreshold] = useState(String(settings.freeShippingThreshold));
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    await onSave({
      whatsappNumber,
      shippingCost: Number(shippingCost),
      freeShippingThreshold: Number(freeShippingThreshold),
    });
    setIsSaving(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label htmlFor="settings-whatsapp" className="block font-bold uppercase tracking-wider text-stone-700 mb-1.5">
            WhatsApp para pedidos
          </label>
          <input
            id="settings-whatsapp"
            type="tel"
            required
            value={whatsappNumber}
            onChange={(e) => setWhatsappNumber(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-rose-400"
          />
        </div>
        <div>
          <label htmlFor="settings-shipping" className="block font-bold uppercase tracking-wider text-stone-700 mb-1.5">
            Costo de envío ($)
          </label>
          <input
            id="settings-shipping"
            type="number"
            min="0"
            step="0.01"
            required
            value={shippingCost}
            onChange={(e) => setShippingCost(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-rose-400"
          />
        </div>
        <div>
          <label htmlFor="settings-free-shipping" className="block font-bold uppercase tracking-wider text-stone-700 mb-1.5">
            Envío gratis desde ($)
          </label>
          <input
            id="settings-free-shipping"
            type="number"
            min="0"
            step="0.01"
            required
            value={freeShippingThreshold}
            onChange={(e) => setFreeShippingThreshold(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-stone-50 border border-stone-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-rose-400"
          />
        </div>
      </div>
      <button
        type="submit"
        id="settings-save-btn"
        disabled={isSaving}
        className="px-5 py-2.5 bg-rose-500 hover:bg-rose-600 disabled:opacity-60 text-white rounded-xl font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
      >
        <Save size={15} />
        <span>{isSaving ? 'Guardando...' : 'Guardar Cambios'}</span>
      </button>
    </form>
  );
};

export const AdminSettings: React.FC<AdminSettingsProps> = ({
  settings,
  onSaveSettings,
  currentUser,
  products,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExportBackup = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      // Read again from the database: the list in memory may still be the visitors' one,
      // with links instead of photos and without hidden products.
      const [allProducts, categories, orders, storeSettings] = await Promise.all([
        api.getProducts(),
        api.getCategories(),
        api.getOrders(),
        api.getSettings(),
      ]);
      const isLink = (photo?: string) => !!photo?.includes('/api/image?');
      if (allProducts.some((p: Product) => isLink(p.mainImage) || p.images?.some(isLink))) {
        throw new Error('Tu sesión ya no es válida. Cierra sesión, vuelve a entrar e inténtalo de nuevo.');
      }

      const backup = {
        exportedAt: new Date().toISOString(),
        products: allProducts,
        categories,
        orders,
        settings: storeSettings,
      };

      const blob = new Blob([JSON.stringify(backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `artecrafts-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error exporting backup', e);
      setExportError(
        `No se descargó el respaldo. ${e instanceof Error ? e.message : 'Inténtalo de nuevo.'}`
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-rose-100 pb-4">
        <div>
          <h2 className="font-serif text-2xl font-bold text-stone-900">
            Configuración
          </h2>
          <p className="text-xs text-stone-500">
            Cambia los datos de envío y pedidos, y descarga una copia de tu tienda
          </p>
        </div>
      </div>

      {/* Shipping & WhatsApp card */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-rose-100/90 shadow-2xs space-y-4">
        <h3 className="font-serif text-base font-bold text-stone-900 border-b border-rose-50 pb-2 flex items-center gap-2">
          <Store size={18} className="text-rose-500" />
          <span>Pedidos y Envío</span>
        </h3>
        {settings ? (
          // The key reloads the fields with the values the server saved.
          <StoreSettingsForm key={JSON.stringify(settings)} settings={settings} onSave={onSaveSettings} />
        ) : (
          <p role="status" className="text-xs text-stone-500">
            Cargando datos... Si no aparecen, recarga la página.
          </p>
        )}
      </div>

      {/* Database & Backups card */}
      <div className="bg-white p-5 sm:p-6 rounded-3xl border border-rose-100/90 shadow-2xs space-y-4">
        <h3 className="font-serif text-base font-bold text-stone-900 border-b border-rose-50 pb-2 flex items-center gap-2">
          <RotateCcw size={18} className="text-rose-500" />
          <span>Gestión de Base de Datos y Respaldos</span>
        </h3>

        <p className="text-xs text-stone-500">
          Actualmente tienes <strong>{products.length} productos</strong> en la base de datos.
          El respaldo incluye los pedidos con datos de tus clientes: guárdalo en un lugar privado.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleExportBackup}
            disabled={isExporting}
            className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download size={14} />
            <span>{isExporting ? 'Preparando respaldo...' : 'Descargar Respaldo JSON'}</span>
          </button>
        </div>
        {exportError && (
          <p role="alert" className="text-xs text-red-700">
            {exportError}
          </p>
        )}
      </div>

      {/* Admin credentials info card */}
      <div className="p-5 rounded-3xl bg-rose-50/60 border border-rose-100 text-xs text-stone-600 space-y-2">
        <div className="flex items-center gap-2 text-rose-900 font-bold">
          <ShieldCheck size={16} className="text-rose-600" />
          <span>Acceso Administrativo Protegido</span>
        </div>
        <p className="text-[11px] leading-relaxed">
          Sesión iniciada como <strong>{currentUser.name}</strong> ({currentUser.email}).
          Para cambiar de cuenta o proteger el equipo en computadoras compartidas, recuerda cerrar sesión al terminar tu trabajo.
        </p>
      </div>
    </div>
  );
};
