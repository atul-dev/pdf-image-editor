import { CheckCircle2, CloudOff, Download, Loader2, RefreshCw, TriangleAlert, Wifi, WifiOff } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useOfflineReadiness } from '@/hooks/useOfflineReadiness';
import { useInstallPrompt } from '@/hooks/useInstallPrompt';
import { describeReadiness } from '@/lib/offline/offline-readiness';
import { useEditorStore, selectIsDirty } from '@/store/editor-store';
import { cn } from '@/utils/cn';

export function OfflineIndicator() {
  const online = useOnlineStatus();
  const { state, applyUpdate } = useOfflineReadiness();
  const { canInstall, install } = useInstallPrompt();
  const { label, detail } = describeReadiness(state);

  const ReadinessIcon =
    state === 'ready'
      ? CheckCircle2
      : state === 'installing'
        ? Loader2
        : state === 'update-available'
          ? RefreshCw
          : state === 'error'
            ? TriangleAlert
            : CloudOff;

  return (
    <div className="flex items-center gap-1.5">
      {canInstall && (
        <Button variant="ghost" size="sm" onClick={() => void install()}>
          <Download /> Install app
        </Button>
      )}
      {state === 'update-available' && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            if (selectIsDirty(useEditorStore.getState()) && !window.confirm('Reloading will discard unsaved changes. Continue?'))
              return;
            applyUpdate();
          }}
        >
          <RefreshCw /> Reload to update
        </Button>
      )}
      <Tooltip content={<span className="block max-w-64">{detail}</span>}>
        <div
          data-testid="offline-readiness"
          data-state={state}
          tabIndex={0}
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
            state === 'ready' && 'border-success/30 bg-success/10 text-success',
            state === 'installing' && 'border-border bg-muted text-muted-foreground',
            (state === 'error' || state === 'update-available') && 'border-warning/40 bg-warning/10 text-warning',
            (state === 'unsupported' || state === 'development') && 'border-border bg-muted text-muted-foreground',
          )}
        >
          <ReadinessIcon className={cn('size-3.5', state === 'installing' && 'animate-spin')} />
          <span className="sr-only sm:not-sr-only">{label}</span>
        </div>
      </Tooltip>
      <Tooltip
        content={
          online
            ? 'Connected. Your files are still processed only on this device.'
            : 'No internet connection. Editing keeps working offline.'
        }
      >
        <div
          data-testid="network-status"
          data-online={online}
          tabIndex={0}
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
            online ? 'border-border text-muted-foreground' : 'border-foreground/20 bg-foreground text-background',
          )}
        >
          {online ? <Wifi className="size-3.5" /> : <WifiOff className="size-3.5" />}
          <span className="sr-only sm:not-sr-only">{online ? 'Online' : 'Offline'}</span>
        </div>
      </Tooltip>
    </div>
  );
}
