import type { z } from 'zod';
import type {
  createLibrarySchema,
  createdLibrarySchema,
  discoverDirectorySchema,
  discoverQuerySchema,
  discoverResultSchema,
  libraryDtoSchema,
  shareLibrarySchema,
  transferOwnershipSchema,
  updateLibrarySchema,
} from '../schemas/libraries';

export type Library = z.infer<typeof libraryDtoSchema>;
export type CreatedLibrary = z.infer<typeof createdLibrarySchema>;
export type DiscoverDirectory = z.infer<typeof discoverDirectorySchema>;
export type DiscoverResult = z.infer<typeof discoverResultSchema>;

export type CreateLibraryInput = z.infer<typeof createLibrarySchema>;
export type UpdateLibraryInput = z.infer<typeof updateLibrarySchema>;
export type DiscoverQuery = z.infer<typeof discoverQuerySchema>;
export type ShareLibraryInput = z.infer<typeof shareLibrarySchema>;
export type TransferOwnershipInput = z.infer<typeof transferOwnershipSchema>;
