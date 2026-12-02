import { unwrap } from '@shared/envelope';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellOff, CheckCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ContentShell } from '../components/ui/ContentShell';
import { EmptyState } from '../components/ui/EmptyState';
import { PageContextBar } from '../components/ui/PageContextBar';
import { ScrollArea } from '../components/ui/ScrollArea';
import { Spinner } from '../components/ui/Spinner';
import { Tabs } from '../components/ui/Tabs';
import { useTranslation } from '../hooks/useTranslation';
import {
  type NotificationFilter,
  type NotificationPage,
  notificationKeys,
} from '../lib/notificationKeys';
import { api } from '../services/api';
import { formatDistanceToNow } from '../utils/format';

type Filter = NotificationFilter;

export function Notifications() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');

  // server data -> React Query; `filter` selects a distinct query key.
  const { data, isLoading: loading } = useQuery({
    queryKey: notificationKeys.list(filter, 50),
    queryFn: async () =>
      unwrap(
        await api.get<NotificationPage>('/notifications', {
          params: { limit: 50, unreadOnly: filter === 'unread' },
        })
      ),
  });

  const items = data?.items ?? [];

  const invalidateNotifications = () =>
    queryClient.invalidateQueries({ queryKey: notificationKeys.all });

  const markRead = useMutation({
    mutationFn: async (id: string) => unwrap(await api.post(`/notifications/${id}/read`)),
    onSuccess: invalidateNotifications,
  });

  const markAllRead = useMutation({
    mutationFn: async () => unwrap(await api.post('/notifications/read-all')),
    onSuccess: invalidateNotifications,
  });

  const acting = markRead.isPending || markAllRead.isPending;
  const handleMarkRead = (id: string) => markRead.mutate(id);
  const handleReadAll = () => markAllRead.mutate();

  const unreadCount = items.filter((n) => !n.read).length;

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <PageContextBar
        title={t('pages.notifications.title')}
        detail={
          unreadCount > 0
            ? t('pages.notifications.detailUnread', { count: unreadCount })
            : t('pages.notifications.detailAllCaughtUp')
        }
        actions={[
          {
            label: t('pages.notifications.btnMarkAllRead'),
            onClick: handleReadAll,
            disabled: acting || unreadCount === 0,
            icon: <CheckCheck className="w-4 h-4" aria-hidden="true" />,
          },
        ]}
        className="border-b-0"
      />
      {/* Filter tabs stay in the header band: they are view state, not actions,
          so they cannot become entries in the bar's actions array. */}
      <div className="border-b border-border px-4 py-2 lg:px-6">
        <div className="mx-auto w-full max-w-[var(--content-max-w)] flex flex-wrap items-center gap-2">
          <Tabs
            options={[
              { id: 'all', label: t('pages.notifications.tabAll') },
              { id: 'unread', label: t('pages.notifications.tabUnread') },
            ]}
            value={filter}
            onChange={setFilter}
            ariaLabel={t('pages.notifications.ariaFilter')}
          />
        </div>
      </div>

      <ScrollArea className="p-4">
        <ContentShell>
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner size="md" label={t('pages.notifications.spinnerLoadingNotifications')} />
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={filter === 'unread' ? BellOff : Bell}
              title={
                filter === 'unread'
                  ? t('pages.notifications.emptyNoUnreadNotifications')
                  : t('pages.notifications.emptyNoNotifications')
              }
              description={
                filter === 'unread'
                  ? t('pages.notifications.emptyEverythingRead')
                  : t('pages.notifications.emptyEventsAppear')
              }
            />
          ) : (
            <ul className="max-w-3xl mx-auto space-y-2">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-start gap-3 px-4 py-3 border border-border rounded-lg bg-bg-elevated ${item.read ? 'opacity-70' : ''}`}
                >
                  <Bell className="w-5 h-5 text-fg-muted flex-shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-fg truncate">{item.title}</p>
                      {!item.read && (
                        <Badge variant="default">{t('pages.notifications.badgeNew')}</Badge>
                      )}
                    </div>
                    {item.message && <p className="text-sm text-fg-muted mt-0.5">{item.message}</p>}
                    <p className="text-xs text-fg-subtle mt-1">
                      {item.type} · {formatDistanceToNow(item.createdAt)}
                    </p>
                  </div>
                  {!item.read && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleMarkRead(item.id)}
                      disabled={acting}
                    >
                      {t('pages.notifications.btnMarkRead')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </ContentShell>
      </ScrollArea>
    </div>
  );
}
