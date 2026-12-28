import {
  ClientQuoteRequest,
  CreateQuoteRequestInput,
  QuoteRequestStatus,
} from '@/types/ppf';
import { supabase, isSupabaseConfigured } from './supabase';

const STORAGE_KEY = 'armorcut_quote_requests_v1';

interface SupabaseQuoteRequestRow {
  id: string;
  code: string;
  vehicle_id: string;
  vehicle_name: string;
  vehicle_brand: string;
  vehicle_year?: number | null;
  license_plate?: string | null;
  panel_ids: string[] | string;
  panel_names: string[] | string;
  material_grade?: 'PREMIUM' | 'COMUN';
  client_name: string;
  client_phone: string;
  client_email?: string | null;
  notes?: string | null;
  status: QuoteRequestStatus;
  created_at: string;
}

const INITIAL_REQUESTS: ClientQuoteRequest[] = [
  {
    id: 'req-demo-1',
    code: 'SOL-2026-1001',
    vehicleId: 'bmw_m2_g87',
    vehicleName: 'BMW M2 Coupé (G87)',
    vehicleBrand: 'BMW',
    vehicleYear: 2023,
    licensePlate: 'AG 492 MK',
    panelIds: ['hood', 'bumper_front', 'fender_left', 'fender_right', 'mirrors', 'headlights'],
    panelNames: [
      'Capot Completo',
      'Paragolpes Delantero',
      'Guardabarros Delantero Izq.',
      'Guardabarros Delantero Der.',
      'Espejos Retrovisores (Par)',
      'Ópticas Delanteras (Par)',
    ],
    materialGrade: 'PREMIUM',
    clientName: 'Santiago Morales',
    clientPhone: '+54 9 11 5842-1930',
    clientEmail: 'santiago.morales@ejemplo.com',
    notes: 'Auto recién retirado de concesionaria, quiero proteger toda la trompa antes de viajar.',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
  },
  {
    id: 'req-demo-2',
    code: 'SOL-2026-1002',
    vehicleId: 'golf_gti_mk7_5p',
    vehicleName: 'Volkswagen Golf GTI MK7 (5 Puertas)',
    vehicleBrand: 'Volkswagen',
    vehicleYear: 2017,
    licensePlate: 'AC 817 TR',
    panelIds: ['hood', 'bumper_front', 'mirrors', 'pillars_a_b', 'door_cups'],
    panelNames: [
      'Capot Completo',
      'Paragolpes Delantero',
      'Espejos Retrovisores (Par)',
      'Parantes A y B (Piano Black)',
      'Manijas / Copas de Puerta',
    ],
    materialGrade: 'PREMIUM',
    clientName: 'Camila Pereyra',
    clientPhone: '+54 9 11 6310-4402',
    notes: 'Me interesan sobre todo los parantes Piano Black y el frente.',
    status: 'PENDING',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
  },
];

function parseStringArray(value: string[] | string | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function mapRowToRequest(row: SupabaseQuoteRequestRow): ClientQuoteRequest {
  return {
    id: row.id,
    code: row.code,
    vehicleId: row.vehicle_id,
    vehicleName: row.vehicle_name,
    vehicleBrand: row.vehicle_brand,
    vehicleYear: row.vehicle_year ?? undefined,
    licensePlate: row.license_plate ?? undefined,
    panelIds: parseStringArray(row.panel_ids),
    panelNames: parseStringArray(row.panel_names),
    materialGrade: row.material_grade || 'PREMIUM',
    clientName: row.client_name,
    clientPhone: row.client_phone,
    clientEmail: row.client_email ?? undefined,
    notes: row.notes ?? undefined,
    status: row.status || 'PENDING',
    createdAt: row.created_at,
  };
}

function readLocalRequests(): ClientQuoteRequest[] {
  if (typeof window === 'undefined') return INITIAL_REQUESTS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_REQUESTS));
      return INITIAL_REQUESTS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : INITIAL_REQUESTS;
  } catch {
    return INITIAL_REQUESTS;
  }
}

function writeLocalRequests(requests: ClientQuoteRequest[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
  } catch (err) {
    console.error('Error saving quote requests locally:', err);
  }
}

function generateRequestCode(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `SOL-${year}-${suffix}`;
}

export const QuoteService = {
  async getRequests(): Promise<ClientQuoteRequest[]> {
    if (isSupabaseConfigured() && supabase) {
      try {
        const { data, error } = await supabase
          .from('ppf_quote_requests')
          .select('*')
          .order('created_at', { ascending: false });

        if (!error && data) {
          return (data as SupabaseQuoteRequestRow[]).map(mapRowToRequest);
        }
      } catch (err) {
        console.warn('Supabase ppf_quote_requests unavailable, falling back to localStorage:', err);
      }
    }
    return readLocalRequests().sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  async createRequest(input: CreateQuoteRequestInput): Promise<ClientQuoteRequest> {
    const newRequest: ClientQuoteRequest = {
      ...input,
      id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      code: generateRequestCode(),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    };

    if (isSupabaseConfigured() && supabase) {
      try {
        const { error } = await supabase.from('ppf_quote_requests').insert({
          id: newRequest.id,
          code: newRequest.code,
          vehicle_id: newRequest.vehicleId,
          vehicle_name: newRequest.vehicleName,
          vehicle_brand: newRequest.vehicleBrand,
          vehicle_year: newRequest.vehicleYear ?? null,
          license_plate: newRequest.licensePlate ?? null,
          panel_ids: newRequest.panelIds,
          panel_names: newRequest.panelNames,
          material_grade: newRequest.materialGrade,
          client_name: newRequest.clientName,
          client_phone: newRequest.clientPhone,
          client_email: newRequest.clientEmail ?? null,
          notes: newRequest.notes ?? null,
          status: newRequest.status,
          created_at: newRequest.createdAt,
        });

        if (!error) {
          // Also keep local cache synced for instant same-browser testing
          const current = readLocalRequests();
          writeLocalRequests([newRequest, ...current]);
          return newRequest;
        }
      } catch (err) {
        console.warn('Supabase insert failed, persisting request in localStorage:', err);
      }
    }

    const current = readLocalRequests();
    writeLocalRequests([newRequest, ...current]);
    return newRequest;
  },

  async updateStatus(id: string, status: QuoteRequestStatus): Promise<void> {
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase
          .from('ppf_quote_requests')
          .update({ status })
          .eq('id', id);
      } catch (err) {
        console.warn('Supabase status update failed, updating localStorage:', err);
      }
    }

    const updated = readLocalRequests().map((r) =>
      r.id === id ? { ...r, status } : r
    );
    writeLocalRequests(updated);
  },

  async deleteRequest(id: string): Promise<void> {
    if (isSupabaseConfigured() && supabase) {
      try {
        await supabase.from('ppf_quote_requests').delete().eq('id', id);
      } catch (err) {
        console.warn('Supabase delete failed, deleting from localStorage:', err);
      }
    }

    const filtered = readLocalRequests().filter((r) => r.id !== id);
    writeLocalRequests(filtered);
  },
};

