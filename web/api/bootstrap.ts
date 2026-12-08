import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/api/client';
import { EMPTY_BOOTSTRAP_DATA, type AmsBootstrapData } from '@/types/db';

export const BOOTSTRAP_QUERY_KEY = ['ams', 'bootstrap'] as const;

export async function fetchBootstrap(): Promise<AmsBootstrapData> {
  const data = await apiFetch<Partial<AmsBootstrapData>>('/bootstrap');
  return {
    ...EMPTY_BOOTSTRAP_DATA,
    ...data,
    versions: {
      ...EMPTY_BOOTSTRAP_DATA.versions,
      ...(data.versions ?? {}),
    },
  };
}

export function useBootstrapQuery() {
  return useQuery({
    queryKey: BOOTSTRAP_QUERY_KEY,
    queryFn: fetchBootstrap,
    staleTime: 60_000,
    retry: 1,
  });
}
