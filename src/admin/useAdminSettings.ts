import { useEffect, useState } from 'react';
import type { OpeningHour, PrivateSettings, SiteSettings } from '@shared/types';
import { api } from '../lib/api';

export type AllSettings = SiteSettings & PrivateSettings;
interface SettingsResponse {
  settings: AllSettings;
  opening_hours: OpeningHour[];
}

let cache: Promise<SettingsResponse> | null = null;
const listeners = new Set<(s: SettingsResponse) => void>();

export function loadAdminSettings(force = false): Promise<SettingsResponse> {
  if (!cache || force) {
    cache = api<SettingsResponse>('/api/admin/settings');
    cache.then((s) => listeners.forEach((l) => l(s))).catch(() => (cache = null));
  }
  return cache;
}

/** Paramètres (fuseau, devise…) partagés par les écrans d'administration. */
export function useAdminSettings(): AllSettings | null {
  const [s, setS] = useState<SettingsResponse | null>(null);
  useEffect(() => {
    listeners.add(setS);
    loadAdminSettings().then(setS).catch(() => undefined);
    return () => void listeners.delete(setS);
  }, []);
  return s?.settings ?? null;
}

export function useAdminSettingsFull(): SettingsResponse | null {
  const [s, setS] = useState<SettingsResponse | null>(null);
  useEffect(() => {
    listeners.add(setS);
    loadAdminSettings().then(setS).catch(() => undefined);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}
