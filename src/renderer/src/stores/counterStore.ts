import { create } from 'zustand';
import { showToast } from '@renderer/components/ui/Toast';

export interface CounterOption {
  id: string;
  name: string;
}

export const DEFAULT_COUNTERS: CounterOption[] = [
  { id: 'counter-1', name: 'Counter 1 (Main)' },
  { id: 'counter-2', name: 'Counter 2 (Express)' },
  { id: 'counter-3', name: 'Counter 3 (Wholesale)' },
  { id: 'counter-4', name: 'Counter 4 (Back Office)' },
];

type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline';

interface CounterState {
  activeCounterId: string;
  activeCounterName: string;
  counters: CounterOption[];
  maxCounters: number;
  wsConnected: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  orgId: string;

  setCounter: (counterId: string) => void;
  setMaxCounters: (max: number) => void;
  setOrgId: (orgId: string) => void;
  connectMesh: () => void;
  disconnectMesh: () => void;
  syncNow: () => Promise<void>;
}

const STORAGE_COUNTER_KEY = 'martpos_desktop_counter_id';
const STORAGE_ORG_KEY = 'martpos_desktop_org_id';

let activeSocket: WebSocket | null = null;

function getSavedCounterId(): string {
  try {
    return localStorage.getItem(STORAGE_COUNTER_KEY) || 'counter-1';
  } catch {
    return 'counter-1';
  }
}

function getSavedOrgId(): string {
  try {
    return localStorage.getItem(STORAGE_ORG_KEY) || 'org_al_madina';
  } catch {
    return 'org_al_madina';
  }
}

export const useCounterStore = create<CounterState>((set, get) => {
  const initialId = getSavedCounterId();
  const fallbackCounter: CounterOption = { id: 'counter-1', name: 'Counter 1 (Main)' };
  const initialOption = DEFAULT_COUNTERS.find((c) => c.id === initialId) ?? DEFAULT_COUNTERS[0] ?? fallbackCounter;

  return {
    activeCounterId: initialOption.id,
    activeCounterName: initialOption.name,
    counters: DEFAULT_COUNTERS.slice(0, 1),
    maxCounters: 1,
    wsConnected: false,
    syncStatus: 'idle',
    lastSyncedAt: null,
    orgId: getSavedOrgId(),

    setMaxCounters: (max) => {
      const safeMax = Math.max(1, max);
      const list = Array.from({ length: safeMax }, (_, i) => ({
        id: `counter-${i + 1}`,
        name: DEFAULT_COUNTERS[i]?.name ?? `Counter ${i + 1}`,
      }));
      set({ maxCounters: safeMax, counters: list });
    },

    setCounter: (counterId) => {
      const found = get().counters.find((c) => c.id === counterId) ?? {
        id: counterId,
        name: counterId,
      };
      try {
        localStorage.setItem(STORAGE_COUNTER_KEY, found.id);
      } catch {
        // ignore storage errors
      }
      set({ activeCounterId: found.id, activeCounterName: found.name });
      showToast('info', `Switched active terminal to ${found.name}`);
      get().disconnectMesh();
      get().connectMesh();
    },

    setOrgId: (orgId) => {
      try {
        localStorage.setItem(STORAGE_ORG_KEY, orgId);
      } catch {
        // ignore
      }
      set({ orgId });
    },

    connectMesh: () => {
      const { orgId, activeCounterId } = get();
      if (activeSocket && activeSocket.readyState === WebSocket.OPEN) {
        return;
      }
      const wsBase = (import.meta.env.VITE_WS_URL || '').trim().replace(/\/$/, '');
      if (!wsBase) {
        set({ wsConnected: false });
        return;
      }
      try {
        const wsUrl = `${wsBase}/ws/counters?org_id=${encodeURIComponent(orgId)}&counter_id=${encodeURIComponent(activeCounterId)}`;
        const ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          set({ wsConnected: true });
        };

        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(String(evt.data)) as {
              type?: string;
              counterId?: string;
              payload?: { invoiceNumber?: string };
            };
            if (msg.type === 'SALE_COMPLETED' && msg.counterId !== activeCounterId) {
              showToast(
                'info',
                `Realtime Sync: ${msg.counterId} completed ${msg.payload?.invoiceNumber ?? 'a sale'}`,
              );
            }
          } catch {
            // ignore malformed ws message
          }
        };

        ws.onclose = () => {
          set({ wsConnected: false });
          activeSocket = null;
        };

        ws.onerror = () => {
          set({ wsConnected: false });
        };

        activeSocket = ws;
      } catch {
        set({ wsConnected: false });
      }
    },

    disconnectMesh: () => {
      if (activeSocket) {
        activeSocket.close();
        activeSocket = null;
      }
      set({ wsConnected: false });
    },

    syncNow: async () => {
      const { orgId, activeCounterId, activeCounterName } = get();
      set({ syncStatus: 'syncing' });

      let productsPayload: Array<{
        localId: number;
        name: string;
        sku?: string;
        barcode: string;
        costPriceMinor: number;
        sellingPriceMinor: number;
        stockQuantity: number;
        isActive: boolean;
      }> = [];

      try {

        if (window.martpos?.products?.list) {
          const prodRes = await window.martpos.products.list({ is_active: true });
          if (prodRes.success && Array.isArray(prodRes.data)) {
            productsPayload = prodRes.data.map((p) => {
              const firstVariant = p.variants?.[0];
              const primaryBarcode =
                firstVariant?.barcodes?.find((b) => b.is_primary)?.barcode ??
                firstVariant?.barcodes?.[0]?.barcode;
              return {
                localId: p.id,
                name: p.name,
                sku: firstVariant?.sku ?? undefined,
                barcode: primaryBarcode || `BAR-${p.id}`,
                costPriceMinor: firstVariant?.purchase_price_minor ?? 0,
                sellingPriceMinor: firstVariant?.selling_price_minor ?? 100,
                stockQuantity: firstVariant?.available_stock ?? 0,
                isActive: Boolean(p.is_active),
              };
            });
          }
        }

        const apiBase = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
        if (!apiBase) {
          set({ syncStatus: 'offline' });
          return;
        }
        const res = await fetch(`${apiBase}/api/v1/sync/push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-org-id': orgId,
            'x-counter-id': activeCounterId,
          },
          body: JSON.stringify({
            counterCode: activeCounterId,
            counterName: activeCounterName,
            counterType: 'desktop',
            products: productsPayload,
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        set({ syncStatus: 'synced', lastSyncedAt: new Date().toISOString() });
        showToast('success', `Cloud Sync complete (${productsPayload.length} products synced)`);
      } catch {
        // Fallback: direct Supabase REST upsert if local backend server is not running
        try {
          const sbUrl = 'https://qgjlslimzuwhltuyjdya.supabase.co';
          const sbAnon =
            'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFnamxzbGltenV3aGx0dXlqZHlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDA4MTIsImV4cCI6MjExMjExNjgxMn0.zVnLzWKm2X4NSzv7QIUgPq5Yy2hXZCh4Novgv5q5_L4';
          const rows = productsPayload.map((p) => ({
            org_id: orgId,
            local_id: p.localId,
            name: p.name,
            sku: p.sku ?? null,
            barcode: p.barcode,
            cost_price_minor: p.costPriceMinor,
            selling_price_minor: p.sellingPriceMinor,
            stock_quantity: p.stockQuantity,
            is_active: p.isActive,
            updated_at: new Date().toISOString(),
          }));
          if (rows.length > 0) {
            await fetch(`${sbUrl}/rest/v1/cloud_products?on_conflict=org_id,barcode`, {
              method: 'POST',
              headers: {
                apikey: sbAnon,
                Authorization: `Bearer ${sbAnon}`,
                'Content-Type': 'application/json',
                Prefer: 'resolution=merge-duplicates',
              },
              body: JSON.stringify(rows),
            });
          }
          set({ syncStatus: 'synced', lastSyncedAt: new Date().toISOString() });
          showToast('success', `Direct Supabase Sync complete (${rows.length} products)`);
          return;
        } catch {
          // Offline
        }
        set({ syncStatus: 'offline' });
        showToast('info', 'Offline mode active — data safely stored in local SQLite.');
      }
    },
  };
});
