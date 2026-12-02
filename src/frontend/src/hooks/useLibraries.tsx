import type {
  CreatedLibrary,
  DiscoverDirectory,
  DiscoverResult,
  Library,
} from '@shared/dto/libraries';
import { unwrap } from '@shared/envelope';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { readCurrentLibraryId, writeCurrentLibraryId } from '../lib/preferences';
import { api } from '../services/api';
import { useAuth } from './useAuth';

export type { CreatedLibrary, DiscoverDirectory, DiscoverResult };

/** React Query key for the server-owned library list (rule A). */
export const LIBRARIES_QUERY_KEY = ['libraries'] as const;

interface LibraryContextType {
  libraries: Library[];
  currentLibrary: Library | null;
  currentLibraryId: string | null;
  loading: boolean;
  isFetching: boolean;
  fetchLibraries: () => Promise<void>;
  setCurrentLibrary: (library: Library | null) => void;
  setCurrentLibraryId: (id: string | null) => void;
  createLibrary: (data: any) => Promise<CreatedLibrary>;
  updateLibrary: (id: string, data: any) => Promise<void>;
  deleteLibrary: (id: string) => Promise<void>;
  discoverLibraryDirs: (path?: string) => Promise<DiscoverResult>;
}

const LibraryContext = createContext<LibraryContextType | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // currentLibraryId is SESSION selection (rule B) + persisted (rule C);
  // single owner = this provider, persisted only via lib/preferences.ts.
  const [currentLibraryId, setCurrentLibraryIdState] = useState<string | null>(
    readCurrentLibraryId
  );
  const explicitClearRef = useRef(false);

  // ---- server data: React Query (rule A) ----
  const librariesQuery = useQuery({
    queryKey: LIBRARIES_QUERY_KEY,
    queryFn: async () => unwrap(await api.get<Library[]>('/libraries')),
    enabled: Boolean(user),
  });

  const libraries = useMemo<Library[]>(() => librariesQuery.data ?? [], [librariesQuery.data]);
  const loading = librariesQuery.isLoading;
  const isFetching = librariesQuery.isFetching;

  // currentLibrary is DERIVED from the ['libraries'] query; NOT a query itself.
  const currentLibrary = useMemo<Library | null>(
    () => libraries.find((l) => l.id === currentLibraryId) ?? null,
    [libraries, currentLibraryId]
  );

  // ---- single write point for currentLibraryId + persistence ----
  // `applyCurrentLibraryId` is the raw setter used by reconcile; it does NOT
  // touch explicitClear. `explicitClear` is only set by an EXTERNAL clear.
  const applyCurrentLibraryId = useCallback((id: string | null) => {
    setCurrentLibraryIdState((prev) => {
      if (prev === id) return prev;
      writeCurrentLibraryId(id);
      return id;
    });
  }, []);

  const setCurrentLibraryId = useCallback(
    (id: string | null) => {
      explicitClearRef.current = id === null;
      applyCurrentLibraryId(id);
    },
    [applyCurrentLibraryId]
  );

  const setCurrentLibrary = useCallback(
    (library: Library | null) => {
      setCurrentLibraryId(library ? library.id : null);
    },
    [setCurrentLibraryId]
  );

  // ---- single reconciliation (replaces old dual reconcile + Layout fallback) ----
  useEffect(() => {
    if (!user) return;
    // still loading: don't clear or fallback prematurely
    if (librariesQuery.isLoading) return;

    // genuinely no libraries (query settled + empty): clear selection
    if (libraries.length === 0) {
      if (currentLibraryId !== null) applyCurrentLibraryId(null);
      return;
    }

    // current selection is valid: keep
    if (currentLibraryId && libraries.some((l) => l.id === currentLibraryId)) return;

    // explicit clear wins (e.g. Settings clears after deleting current library)
    if (explicitClearRef.current && currentLibraryId === null) return;

    // restore saved, else fallback to first
    const saved = readCurrentLibraryId();
    if (saved && libraries.some((l) => l.id === saved)) {
      applyCurrentLibraryId(saved);
      return;
    }
    applyCurrentLibraryId(libraries[0]?.id ?? null);
  }, [libraries, user, currentLibraryId, applyCurrentLibraryId, librariesQuery.isLoading]);

  // ---- fetchLibraries preserved API: now invalidation ----
  const fetchLibraries = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: LIBRARIES_QUERY_KEY });
  }, [queryClient]);

  const invalidateLibraries = useCallback(
    () => queryClient.invalidateQueries({ queryKey: LIBRARIES_QUERY_KEY }),
    [queryClient]
  );

  // ---- mutations (rule A); preserve return + error semantics ----
  const createLibraryMutation = useMutation({
    mutationFn: async (data: any) => unwrap(await api.post<CreatedLibrary>('/libraries', data)),
    onSuccess: invalidateLibraries,
  });
  const createLibrary = useCallback(
    async (data: any): Promise<CreatedLibrary> => {
      const created = await createLibraryMutation.mutateAsync(data);
      return created;
    },
    [createLibraryMutation]
  );

  const updateLibraryMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: any }) =>
      unwrap(await api.patch<void>(`/libraries/${id}`, data)),
    onSuccess: invalidateLibraries,
  });
  const updateLibrary = useCallback(
    async (id: string, data: any): Promise<void> => {
      await updateLibraryMutation.mutateAsync({ id, data });
    },
    [updateLibraryMutation]
  );

  const deleteLibraryMutation = useMutation({
    mutationFn: async (id: string) => unwrap(await api.delete<void>(`/libraries/${id}`)),
    onSuccess: async (_data, id) => {
      await invalidateLibraries();
      queryClient.removeQueries({ queryKey: ['file-tree', id] });
    },
  });
  const deleteLibrary = useCallback(
    async (id: string): Promise<void> => {
      await deleteLibraryMutation.mutateAsync(id);
    },
    [deleteLibraryMutation]
  );

  // discover stays a plain async (event-driven, not subscribed); not cached.
  const discoverLibraryDirs = useCallback(
    async (path?: string): Promise<DiscoverResult> =>
      unwrap(await api.get<DiscoverResult>('/libraries/discover', { params: { path } })),
    []
  );

  // ---- logout cleanup: clear query cache + selection + key ----
  // Only on an ACTUAL logout transition (was logged in -> now not). The initial
  // `user === null` (while auth is still resolving) must NOT wipe the persisted
  // currentLibraryId, otherwise saved restore on load would always break.
  const hadUserRef = useRef(false);
  useEffect(() => {
    if (user) {
      hadUserRef.current = true;
      return;
    }
    if (!hadUserRef.current) return;
    queryClient.removeQueries({ queryKey: LIBRARIES_QUERY_KEY });
    queryClient.removeQueries({ queryKey: ['file-tree'] });
    queryClient.removeQueries({ queryKey: ['notifications'] });
    queryClient.removeQueries({ queryKey: ['diagnostics'] });
    explicitClearRef.current = false;
    setCurrentLibraryIdState(null);
    writeCurrentLibraryId(null);
    hadUserRef.current = false;
  }, [user, queryClient]);

  return (
    <LibraryContext.Provider
      value={{
        libraries,
        currentLibrary,
        currentLibraryId,
        loading,
        isFetching,
        fetchLibraries,
        setCurrentLibrary,
        setCurrentLibraryId,
        createLibrary,
        updateLibrary,
        deleteLibrary,
        discoverLibraryDirs,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibraries() {
  const context = useContext(LibraryContext);
  if (!context) {
    throw new Error('useLibraries must be used within a LibraryProvider');
  }
  return context;
}
