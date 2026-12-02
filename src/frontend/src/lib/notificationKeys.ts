/** Notifications query keys + wire types (server data -> React Query, rule A). */
export type NotificationFilter = 'all' | 'unread';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message?: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  nextCursor?: string;
  hasMore: boolean;
}

export const notificationKeys = {
  all: ['notifications'] as const,
  lists: () => [...notificationKeys.all, 'list'] as const,
  list: (filter: NotificationFilter, limit: number) =>
    [...notificationKeys.lists(), { filter, limit }] as const,
  unread: () => [...notificationKeys.all, 'unread'] as const,
};
