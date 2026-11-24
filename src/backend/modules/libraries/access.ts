import { and, eq } from 'drizzle-orm';
import { getDb } from '../../db/index.js';
import { libraries } from '../../db/schema/libraries.js';
import { libraryMembers } from '../../db/schema/libraries.js';
import { users } from '../../db/schema/users.js';
import { AuthorizationError, NotFoundError } from '../../utils/errors.js';

export async function checkLibraryAccess(
  userId: string,
  libraryId: string,
  requiredRole?: 'owner' | 'admin' | 'member' | 'viewer'
) {
  const db = getDb();

  const library = await db.query.libraries.findFirst({
    where: eq(libraries.id, libraryId),
  });

  if (!library) {
    throw new NotFoundError('Library', libraryId);
  }

  if (library.ownerId === userId) {
    return { library, role: 'owner' };
  }

  // Global admins see every library in getAccessibleLibraries; honour the same
  // rule here so a listed library is always openable.
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (user?.role === 'admin') {
    return { library, role: 'admin' };
  }

  const member = await db.query.libraryMembers.findFirst({
    where: and(eq(libraryMembers.libraryId, libraryId), eq(libraryMembers.userId, userId)),
  });

  if (!member) {
    throw new AuthorizationError('Access denied to this library');
  }

  if (requiredRole) {
    const roleHierarchy = { owner: 3, admin: 2, member: 1, viewer: 0 };
    if (roleHierarchy[member.role] < roleHierarchy[requiredRole]) {
      throw new AuthorizationError(`Requires ${requiredRole} role`);
    }
  }

  return { library, role: member.role };
}

export async function getAccessibleLibraries(userId: string, userRole: string) {
  const db = getDb();

  if (userRole === 'admin') {
    return db.query.libraries.findMany();
  }

  const owned = await db.query.libraries.findMany({
    where: eq(libraries.ownerId, userId),
  });

  const memberships = await db.query.libraryMembers.findMany({
    where: eq(libraryMembers.userId, userId),
    with: { library: true },
  });

  const shared = memberships.map((m) => m.library).filter(Boolean);

  return [...owned, ...shared];
}
