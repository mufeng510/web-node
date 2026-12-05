import { unwrap } from '@shared/envelope';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  BrainCircuit,
  CheckCircle,
  Database,
  GitBranch,
  HardDrive,
  Server,
  Settings2,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '../../../components/ui/Card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/Dialog';
import { Input } from '../../../components/ui/Input';
import { Spinner } from '../../../components/ui/Spinner';
import { StatCard } from '../../../components/ui/StatCard';
import { useLibraries } from '../../../hooks/useLibraries';
import { useTranslation } from '../../../hooks/useTranslation';
import { api } from '../../../services/api';
import { formatDistanceToNow } from '../../../utils/format';

interface HealthCheck {
  healthy: boolean;
  checks: Record<string, boolean>;
  timestamp: string;
}

interface StatusData {
  version: string;
  environment: string;
  database: { size: number; tables: Record<string, number> };
  storage: { dataRoot: string; appDataRoot: string };
  uptime: number;
  memory: NodeJS.MemoryUsage;
}

export default function DiagnosticsSection() {
  const { t } = useTranslation();
  const { currentLibrary } = useLibraries();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const libraryId = currentLibrary?.id;

  // ---- local UI-only state (not server data) ----
  const [showExport, setShowExport] = useState(false);
  const [gitNotice, setGitNotice] = useState('');
  const [showCommit, setShowCommit] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');

  // ---- server data -> React Query, all under ['diagnostics',...] (rule A) ----
  const healthQuery = useQuery({
    queryKey: ['diagnostics', 'health'],
    queryFn: async () => unwrap(await api.get<HealthCheck>('/diagnostics/health')),
    refetchInterval: 30000,
  });
  const statusQuery = useQuery({
    queryKey: ['diagnostics', 'status'],
    queryFn: async () => unwrap(await api.get<StatusData>('/diagnostics/status')),
    refetchInterval: 30000,
  });
  const gitStatusQuery = useQuery({
    queryKey: ['diagnostics', 'git', libraryId, 'status'],
    queryFn: async () =>
      unwrap(
        await api.get<{ status: { current: string | null; files: unknown[] } }>(
          `/git/${libraryId}/status`
        )
      ),
    enabled: Boolean(libraryId),
    retry: false,
  });
  const gitConfigQuery = useQuery({
    queryKey: ['diagnostics', 'git', libraryId, 'config'],
    queryFn: async () => unwrap(await api.get<{ remoteUrl: string }>(`/git/${libraryId}/config`)),
    enabled: Boolean(libraryId),
    retry: false,
  });
  const providersQuery = useQuery({
    queryKey: ['diagnostics', 'providers'],
    queryFn: async () =>
      unwrap(await api.get<{ id: string; name: string; type: string }[]>('/ai/providers')),
  });
  const backupsQuery = useQuery({
    queryKey: ['diagnostics', 'backups'],
    queryFn: async () =>
      unwrap(
        await api.get<{ items: { id: string; size: number; createdAt: string; status: string }[] }>(
          '/backup',
          { params: { limit: '5' } }
        )
      ),
  });
  const migrationsQuery = useQuery({
    queryKey: ['diagnostics', 'migrations'],
    queryFn: async () => unwrap(await api.get<{ migrations: unknown[] }>('/migration/status')),
  });
  // Manual, non-polling export: stays disabled until explicitly triggered (unchanged wiring).
  const exportQuery = useQuery({
    queryKey: ['diagnostics', 'export'],
    queryFn: async () => unwrap(await api.get<unknown>('/diagnostics/export')),
    enabled: false,
  });
  const [exportData, setExportData] = useState<unknown>(null);

  const health = healthQuery.data ?? null;
  const status = statusQuery.data ?? null;
  const loading = healthQuery.isLoading || statusQuery.isLoading;
  const providers = providersQuery.data ?? null;
  const backups = backupsQuery.data?.items ?? null;
  const migrations = migrationsQuery.data?.migrations ?? null;

  // Derived from keyed queries; `enabled` + `retry:false` keeps the original
  // "select a library" / "not a git repo" messaging.
  const gitInfo =
    libraryId && gitStatusQuery.data
      ? {
          branch: gitStatusQuery.data.status.current || 'detached',
          clean: (gitStatusQuery.data.status.files ?? []).length === 0,
          changed: (gitStatusQuery.data.status.files ?? []).length,
          remote: gitConfigQuery.data?.remoteUrl || null,
        }
      : null;
  const gitMessage = !libraryId
    ? t('sections.diagnostics.msgSelectLibrary')
    : gitStatusQuery.isError
      ? t('sections.diagnostics.msgNotRepo')
      : null;

  const handleRefresh = () => {
    queryClient.invalidateQueries({ queryKey: ['diagnostics'] });
  };

  const fetchExport = async () => {
    const result = await exportQuery.refetch();
    if (result.data !== undefined) setExportData(result.data);
  };

  // Git write ops as a mutation; invalidates only the git slice on success.
  const gitOpMutation = useMutation({
    mutationFn: async ({
      op,
      body,
    }: { op: 'commit' | 'push' | 'pull'; body: Record<string, unknown> }) =>
      unwrap(await api.post<unknown>(`/git/${libraryId}/${op}`, body)),
    onSuccess: (_data, { op }) => {
      setGitNotice(
        op === 'commit'
          ? t('sections.diagnostics.msgCommitted')
          : op === 'push'
            ? t('sections.diagnostics.msgPushed')
            : t('sections.diagnostics.msgPulled')
      );
      setShowCommit(false);
      setCommitMessage('');
      queryClient.invalidateQueries({ queryKey: ['diagnostics', 'git', libraryId] });
    },
    onError: (error, { op }) => {
      setGitNotice(
        error instanceof Error && error.message
          ? error.message
          : t('sections.diagnostics.messageActionFailed', { op })
      );
    },
  });
  const gitBusy = gitOpMutation.isPending;

  const runGitOp = (op: 'commit' | 'push' | 'pull', body: Record<string, unknown> = {}) => {
    if (!libraryId || gitBusy) return;
    setGitNotice('');
    gitOpMutation.mutate({ op, body });
  };

  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${Number.parseFloat((bytes / k ** i).toFixed(2))} ${sizes[i]}`;
  };

  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return `${days}d ${hours}h ${minutes}m`;
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center gap-3 text-fg-muted">
        <Spinner label={t('sections.diagnostics.spinnerLoadingDiagnostics')} />
        <span>{t('sections.diagnostics.textLoading')}</span>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard
          title={t('sections.diagnostics.cardHealth')}
          value={
            health?.healthy
              ? t('sections.diagnostics.statusHealthy')
              : t('sections.diagnostics.statusUnhealthy')
          }
          icon={health?.healthy ? CheckCircle : AlertCircle}
          iconClassName={health?.healthy ? 'text-success' : 'text-destructive'}
          details={Object.entries(health?.checks || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between text-xs">
              <span className="capitalize text-fg-muted">{k.replace(/_/g, ' ')}</span>
              <Badge variant={v ? 'success' : 'destructive'}>
                {v ? t('sections.diagnostics.statusOk') : t('sections.diagnostics.statusFailed')}
              </Badge>
            </div>
          ))}
        />
        <StatCard
          title={t('sections.diagnostics.cardDatabase')}
          value={formatBytes(status?.database?.size || 0)}
          icon={Database}
          iconClassName="text-primary"
          details={Object.entries(status?.database?.tables || {}).map(([k, v]) => (
            <div key={k} className="flex justify-between text-xs">
              <span className="capitalize text-fg-muted">{k}</span>
              <span className="text-fg">{v}</span>
            </div>
          ))}
        />
        <StatCard
          title={t('sections.diagnostics.cardStorage')}
          value={`${status?.storage?.dataRoot} / ${status?.storage?.appDataRoot}`}
          icon={HardDrive}
          details={[
            <div key="data" className="flex justify-between text-xs">
              <span className="text-fg-muted">{t('sections.diagnostics.labelDataRoot')}</span>
              <span className="text-fg">{status?.storage?.dataRoot}</span>
            </div>,
            <div key="app" className="flex justify-between text-xs">
              <span className="text-fg-muted">{t('sections.diagnostics.labelAppDataRoot')}</span>
              <span className="text-fg">{status?.storage?.appDataRoot}</span>
            </div>,
          ]}
        />
        <StatCard
          title={t('sections.diagnostics.cardSystem')}
          value={formatUptime(status?.uptime || 0)}
          icon={Server}
          details={[
            <div key="mem" className="flex justify-between text-xs">
              <span className="text-fg-muted">{t('sections.diagnostics.labelMemory')}</span>
              <span className="text-fg">
                {formatBytes(status?.memory?.heapUsed || 0)} /{' '}
                {formatBytes(status?.memory?.heapTotal || 0)}
              </span>
            </div>,
            <div key="env" className="flex justify-between text-xs">
              <span className="text-fg-muted">{t('sections.diagnostics.labelEnvironment')}</span>
              <span className="text-fg">{status?.environment}</span>
            </div>,
            <div key="ver" className="flex justify-between text-xs">
              <span className="text-fg-muted">{t('sections.diagnostics.labelVersion')}</span>
              <span className="text-fg">{status?.version}</span>
            </div>,
          ]}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-fg-muted" aria-hidden="true" />{' '}
              {t('sections.diagnostics.cardGitStatus')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {gitInfo ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-fg-muted">{t('sections.diagnostics.labelBranch')}</span>
                  <span className="text-fg">{gitInfo.branch}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-fg-muted">
                    {t('sections.diagnostics.labelWorkingTree')}
                  </span>
                  <Badge variant={gitInfo.clean ? 'success' : 'destructive'}>
                    {gitInfo.clean
                      ? t('sections.diagnostics.badgeClean')
                      : `${gitInfo.changed} changed`}
                  </Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-muted">{t('sections.diagnostics.labelLibrary')}</span>
                  <span className="text-fg truncate max-w-[160px]">{currentLibrary?.name}</span>
                </div>
                {gitInfo.remote && (
                  <div className="flex justify-between">
                    <span className="text-fg-muted">{t('sections.diagnostics.labelRemote')}</span>
                    <span className="text-fg truncate max-w-[160px]">{gitInfo.remote}</span>
                  </div>
                )}
                <div className="flex gap-2 pt-1 flex-wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setShowCommit(true)}
                    disabled={gitBusy || !currentLibrary}
                  >
                    {t('sections.diagnostics.btnCommit')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => runGitOp('push')}
                    disabled={gitBusy || !currentLibrary}
                  >
                    {gitBusy
                      ? t('sections.diagnostics.btnWorking')
                      : t('sections.diagnostics.btnPush')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => runGitOp('pull')}
                    disabled={gitBusy || !currentLibrary}
                  >
                    {gitBusy
                      ? t('sections.diagnostics.btnWorking')
                      : t('sections.diagnostics.btnPull')}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate('/settings?tab=git')}
                    disabled={!currentLibrary}
                  >
                    <Settings2 className="w-4 h-4" aria-hidden="true" />
                    {t('sections.diagnostics.btnConfigure')}
                  </Button>
                </div>
                {gitNotice && <output className="block text-sm text-fg-muted">{gitNotice}</output>}
              </div>
            ) : (
              <div className="text-sm text-fg-muted">
                {gitMessage || t('sections.diagnostics.textLoading')}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BrainCircuit className="w-5 h-5 text-fg-muted" aria-hidden="true" />{' '}
              {t('sections.diagnostics.cardAiServices')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {providers === null ? (
              <div className="text-sm text-fg-muted">{t('sections.diagnostics.textLoading')}</div>
            ) : providers.length === 0 ? (
              <div className="text-sm text-fg-muted">
                {t('sections.diagnostics.textNoAiProviders')}
              </div>
            ) : (
              <div className="space-y-2 text-sm">
                {providers.map((p) => (
                  <div key={p.id} className="flex justify-between">
                    <span className="text-fg truncate max-w-[160px]">{p.name}</span>
                    <Badge variant="success">{p.type}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="w-5 h-5 text-fg-muted" aria-hidden="true" />{' '}
              {t('sections.diagnostics.cardBackups')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {backups === null ? (
              <div className="text-sm text-fg-muted">{t('sections.diagnostics.textLoading')}</div>
            ) : backups.length === 0 ? (
              <div className="text-sm text-fg-muted">{t('sections.diagnostics.textNoBackups')}</div>
            ) : (
              <ul className="space-y-1.5 text-sm">
                {backups.map((b) => (
                  <li key={b.id} className="flex justify-between gap-2">
                    <span className="text-fg-muted truncate">
                      {formatDistanceToNow(b.createdAt)}
                    </span>
                    <span className="text-fg flex-shrink-0">
                      {formatBytes(b.size)} · {b.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Server className="w-5 h-5 text-fg-muted" aria-hidden="true" />{' '}
              {t('sections.diagnostics.cardMigrations')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {migrations === null ? (
              <div className="text-sm text-fg-muted">{t('sections.diagnostics.textLoading')}</div>
            ) : (
              <div className="text-sm text-fg-muted">
                {t('sections.diagnostics.textMigrationsApplied', {
                  count: migrations.length,
                  s: migrations.length === 1 ? '' : 's',
                })}
                . Schema upgrades run via CLI.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={showCommit} onOpenChange={setShowCommit}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>{t('sections.diagnostics.dialogCommitChanges')}</DialogTitle>
            <DialogDescription>
              {t('sections.diagnostics.dialogCommitChangesDesc', {
                libraryName: currentLibrary?.name ?? '',
              })}
            </DialogDescription>
          </DialogHeader>
          <div className="p-6">
            <Input
              aria-label={t('sections.diagnostics.labelCommitMessage')}
              label={t('sections.diagnostics.labelCommitMessage')}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={t('sections.diagnostics.placeholderCommitMessage')}
            />
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setShowCommit(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() => runGitOp('commit', { message: commitMessage.trim() })}
              disabled={gitBusy || !commitMessage.trim()}
            >
              {gitBusy
                ? t('sections.diagnostics.btnCommitting')
                : t('sections.diagnostics.btnCommit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showExport} onOpenChange={setShowExport}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{t('sections.diagnostics.dialogExport')}</DialogTitle>
          </DialogHeader>
          <div className="p-0">
            <div className="max-h-[50vh] overflow-auto p-4 font-mono text-xs bg-bg">
              <pre className="text-fg">{JSON.stringify(exportData, null, 2)}</pre>
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setShowExport(false)}>
              {t('sections.diagnostics.btnClose')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
