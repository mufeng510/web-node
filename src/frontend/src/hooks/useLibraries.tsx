import type {
  CreatedLibrary,
  DiscoverDirectory,
  DiscoverResult,
  Library,
} from '@shared/dto/libraries';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
import { useAuth } from './useAuth';

// 外部 import 路径保持兼容（Dashboard.tsx 等从本模块引用这些类型）。
export type { CreatedLibrary, DiscoverDirectory, DiscoverResult };

interface LibraryContextType {
  libraries: Library[];
  currentLibrary: Library | null;
  loading: boolean;
  fetchLibraries: () => Promise<void>;
  setCurrentLibrary: (library: Library | null) => void;
  createLibrary: (data: any) => Promise<CreatedLibrary>;
  updateLibrary: (id: string, data: any) => Promise<void>;
  deleteLibrary: (id: string) => Promise<void>;
  discoverLibraryDirs: (path?: string) => Promise<DiscoverResult>;
}

const LibraryContext = createContext<LibraryContextType | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [libraries, setLibraries] = useState<Library[]>([]);
  const [currentLibrary, setCurrentLibraryState] = useState<Library | null>(null);
  const [loading, setLoading] = useState(false);

  const setCurrentLibrary = (library: Library | null) => {
    setCurrentLibraryState(library);
    if (library) {
      localStorage.setItem('currentLibraryId', library.id);
    } else {
      localStorage.removeItem('currentLibraryId');
    }
  };

  const fetchLibraries = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.get<Library[]>('/libraries');
      if (response.success) {
        setLibraries(response.data);
        const saved = localStorage.getItem('currentLibraryId');
        if (saved) {
          const lib = response.data.find((l) => l.id === saved);
          if (lib) setCurrentLibrary(lib);
        } else if (response.data.length > 0) {
          setCurrentLibrary(response.data[0] ?? null);
        }
      }
    } catch (error) {
      console.error('Failed to fetch libraries:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  const createLibrary = async (data: any) => {
    const response = await api.post<CreatedLibrary>('/libraries', data);
    if (response.success) {
      await fetchLibraries();
      return response.data;
    }
    throw new Error(response.error?.message || 'Failed to create library');
  };

  const updateLibrary = async (id: string, data: any) => {
    const response = await api.patch<void>(`/libraries/${id}`, data);
    if (response.success) {
      await fetchLibraries();
    } else {
      throw new Error(response.error?.message || 'Failed to update library');
    }
  };

  const deleteLibrary = async (id: string) => {
    const response = await api.delete<void>(`/libraries/${id}`);
    if (response.success) {
      await fetchLibraries();
    } else {
      throw new Error(response.error?.message || 'Failed to delete library');
    }
  };

  const discoverLibraryDirs = async (path?: string): Promise<DiscoverResult> => {
    const response = await api.get<DiscoverResult>('/libraries/discover', {
      params: { path },
    });
    if (response.success) {
      return response.data;
    }
    throw new Error(response.error?.message || 'Failed to discover directories');
  };

  useEffect(() => {
    if (user) {
      fetchLibraries();
    } else {
      setLibraries([]);
      setCurrentLibraryState(null);
    }
  }, [user, fetchLibraries]);

  return (
    <LibraryContext.Provider
      value={{
        libraries,
        currentLibrary,
        loading,
        fetchLibraries,
        setCurrentLibrary,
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
