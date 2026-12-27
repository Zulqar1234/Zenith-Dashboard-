import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Download,
  Filter,
  RefreshCw,
  Search,
  Ticket,
} from 'lucide-react';
import type { AuditLogEntry } from '../../types/zenith';
import { copyToClipboard } from '../../lib/clipboard';
import { Modal, SectionCard } from '../UiPrimitives';

export { MessageBuilderModule } from './MessageBuilderV2';
// Complete Audit Action Types list matching user request & screenshots
const AUDIT_ACTION_TYPES = [
  'All Actions',
  'Modify Bot Profile',
  'Update Prefix',
  'Update Theme',
  'Update Suggestions Settings',
  'Add Translator Mapping',
  'Delete Translator Mapping',
  'Delete Modlog Case',
  'Update Automod Settings',
  'Toggle Command State',
  'Create Autoresponder',
  'Delete Autoresponder',
  'Create Channel',
  'Delete Channel',
  'Rename Channel',
  'Reorder Channels',
  'Update Channel Permissions',
  'Channel Quick Action',
  'Update Auto Role Settings',
  'Add Media Channel',
  'Remove Media Channel',
  'Add Media Channel Bypass',
  'Remove Media Channel Bypass',
  'Update Welcomer Settings',
  'Create Ticket Panel',
  'Delete Ticket Panel',
  'Update Global Ticket Settings',
  'Update Message Builder',
  'Update Events',
  'Update Temp Voice',
  'Update Notifications',
  'Update Role Sync',
];

function deriveActionType(entry: AuditLogEntry): string {
  if (entry.actionType) return entry.actionType;
  const m = entry.module.toLowerCase();
  const a = entry.action.toLowerCase();
  if (m.includes('custom bot') || a.includes('bot profile') || a.includes('avatar')) return 'Modify Bot Profile';
  if (a.includes('prefix')) return 'Update Prefix';
  if (a.includes('theme')) return 'Update Theme';
  if (m.includes('suggestion')) return 'Update Suggestions Settings';
  if (m.includes('translator')) return a.includes('delete') ? 'Delete Translator Mapping' : 'Add Translator Mapping';
  if (m.includes('modlog') && a.includes('remov')) return 'Delete Modlog Case';
  if (m.includes('automod')) return 'Update Automod Settings';
  if (m.includes('command')) return 'Toggle Command State';
  if (m.includes('autoresponder')) return a.includes('delete') ? 'Delete Autoresponder' : 'Create Autoresponder';
  if (m.includes('welcomer')) return 'Update Welcomer Settings';
  if (m.includes('ticket')) return a.includes('create') ? 'Create Ticket Panel' : a.includes('delete') ? 'Delete Ticket Panel' : 'Update Global Ticket Settings';
  if (m.includes('message builder')) return 'Update Message Builder';
  if (m.includes('event')) return 'Update Events';
  return `Update ${entry.module}`;
}

function actionBadgeCls(actionType: string): string {
  const lower = actionType.toLowerCase();
  if (lower.startsWith('create') || lower.startsWith('add')) {
    return 'bg-[#0e2418] text-[#4ade80] border-[#1f633e]';
  }
  if (lower.startsWith('delete') || lower.startsWith('remove')) {
    return 'bg-[#2a1216] text-[#ff6b70] border-[#78262d]';
  }
  return 'bg-[#101f33] text-[#60a5fa] border-[#1f4d82]';
}

export const AuditLogsModule: React.FC<{
  logs: AuditLogEntry[];
  guildName: string;
  onRefreshLogs?: () => void;
  onToast?: (type: 'success' | 'error' | 'info', text: string) => void;
}> = ({ logs, guildName, onRefreshLogs, onToast }) => {
  const [search, setSearch] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [actionSearch, setActionSearch] = useState('');
  const [selectedActions, setSelectedActions] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'date' | 'username' | 'actionType'>('date');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');

  // Pending modal state
  const [pendingActions, setPendingActions] = useState<string[]>([]);
  const [pendingSort, setPendingSort] = useState<'date' | 'username' | 'actionType'>('date');
  const [pendingOrder, setPendingOrder] = useState<'desc' | 'asc'>('desc');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const openFilterModal = () => {
    setPendingActions(selectedActions);
    setPendingSort(sortBy);
    setPendingOrder(order);
    setActionSearch('');
    setDropdownOpen(false);
    setFilterOpen(true);
  };

  const togglePendingAction = (action: string) => {
    if (action === 'All Actions') {
      setPendingActions([]);
      return;
    }
    setPendingActions((prev) => (prev.includes(action) ? prev.filter((x) => x !== action) : [...prev, action]));
  };

  const processed = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = logs
      .map((l) => ({ ...l, resolvedType: deriveActionType(l) }))
      .filter((l) => {
        if (selectedActions.length > 0 && !selectedActions.includes(l.resolvedType)) return false;
        if (
          q &&
          !l.resolvedType.toLowerCase().includes(q) &&
          !l.module.toLowerCase().includes(q) &&
          !l.action.toLowerCase().includes(q) &&
          !l.actor.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date') cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
      else if (sortBy === 'username') cmp = a.actor.localeCompare(b.actor);
      else cmp = a.resolvedType.localeCompare(b.resolvedType);
      return order === 'desc' ? -cmp : cmp;
    });
    return list;
  }, [logs, search, selectedActions, sortBy, order]);

  const totalPages = Math.max(1, Math.ceil(processed.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = processed.slice((safePage - 1) * pageSize, safePage * pageSize);

  const visibleActionOptions = AUDIT_ACTION_TYPES.filter(
    (a) => !actionSearch.trim() || a.toLowerCase().includes(actionSearch.toLowerCase())
  );

  const exportJson = () => {
    const payload = selectedIds.length > 0 ? processed.filter((p) => selectedIds.includes(p.id)) : processed;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zenith-audit-logs-${guildName.replace(/\W+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.('success', `Exported ${payload.length} audit log entries.`);
  };

  return (
    <div className="space-y-6">
      {/* Header Card matching image_6ab199ec.png & image_2bdb85c8.png */}
      <SectionCard className="p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <ClipboardList className="w-5 h-5 text-[#ff4d52]" />
            <h2 className="text-[20px] font-extrabold text-white tracking-tight">Dashboard Audit Logs</h2>
          </div>
          <p className="text-[13px] text-[#8a8a95] mt-1">
            Tracks every action and configuration change made on this server&apos;s dashboard. Read-only.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#777782] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search audit logs..."
              className="h-9 w-52 pl-9 pr-3 rounded-lg bg-[#09090c] border border-[#22222b] text-xs text-white placeholder:text-[#6f6f7e] focus:border-[#ff4d52]/65 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={openFilterModal}
            className="h-9 px-3.5 rounded-lg bg-[#1d1114] hover:bg-[#2b151a] border border-[#7c272e] text-[#ff5a5f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Filter className="w-3.5 h-3.5" />
            Filter &amp; Sort
            {selectedActions.length > 0 && (
              <span className="ml-0.5 px-1.5 rounded bg-[#ff4d52] text-white text-[10px]">
                {selectedActions.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={exportJson}
            className="h-9 px-3.5 rounded-lg bg-[#1d1114] hover:bg-[#2b151a] border border-[#7c272e] text-[#ff5a5f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Export
          </button>
          <button
            type="button"
            onClick={() => onRefreshLogs?.()}
            className="h-9 px-3.5 rounded-lg bg-[#1d1114] hover:bg-[#2b151a] border border-[#7c272e] text-[#ff5a5f] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh Logs
          </button>
        </div>
      </SectionCard>

      {/* Audit Table Card matching image_2bdb85c8.png */}
      <SectionCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0b0b0f] border-b border-[#1d1d26] text-[10.5px] font-bold uppercase tracking-[0.09em] text-[#888896]">
                <th className="w-10 px-4 py-3.5">
                  <input
                    type="checkbox"
                    checked={pageItems.length > 0 && pageItems.every((i) => selectedIds.includes(i.id))}
                    onChange={(e) => {
                      if (e.target.checked) setSelectedIds(pageItems.map((i) => i.id));
                      else setSelectedIds([]);
                    }}
                    className="w-3.5 h-3.5 rounded accent-[#ff4d52] cursor-pointer"
                  />
                </th>
                <th className="w-8 px-1 py-3.5" />
                <th className="px-4 py-3.5 whitespace-nowrap">Time</th>
                <th className="px-4 py-3.5 whitespace-nowrap">User</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Action Type</th>
                <th className="px-4 py-3.5">Quick Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171720]">
              {pageItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-sm text-[#7f7f8c]">
                    No audit log entries match the current filters.
                  </td>
                </tr>
              ) : (
                pageItems.map((entry) => {
                  const isExpanded = expandedId === entry.id;
                  return (
                    <React.Fragment key={entry.id}>
                      <tr className="hover:bg-white/[0.02] transition-colors">
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(entry.id)}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, entry.id] : prev.filter((x) => x !== entry.id)
                              )
                            }
                            className="w-3.5 h-3.5 rounded accent-[#ff4d52] cursor-pointer"
                          />
                        </td>
                        <td className="px-1 py-3.5">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                            className="text-[#8a8a98] hover:text-white p-1 cursor-pointer"
                            aria-label="Toggle details"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                        <td className="px-4 py-3.5 text-[12px] text-[#9b9baa] font-medium whitespace-nowrap tabular-nums">
                          {new Date(entry.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <p className="text-[13px] font-bold text-white leading-tight">{entry.actor}</p>
                          <p className="text-[10.5px] font-mono text-[#7a7a88]">{entry.actorId}</p>
                        </td>
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold border ${actionBadgeCls(
                              entry.resolvedType
                            )}`}
                          >
                            {entry.resolvedType}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-[12.5px] text-[#c4c4d0]">
                          {entry.action || 'No parameters modified.'}
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-[#09090d]">
                          <td colSpan={6} className="px-12 py-4">
                            <div className="rounded-lg bg-[#101016] border border-[#1f1f2b] p-3.5 text-xs space-y-1.5">
                              <div className="flex items-center justify-between text-[#888896]">
                                <span className="font-bold uppercase tracking-wider text-[10px]">Audit Payload</span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await copyToClipboard(JSON.stringify(entry, null, 2));
                                      onToast?.('success', 'Copied audit entry JSON.');
                                    } catch (error) {
                                      onToast?.('error', error instanceof Error ? error.message : 'Could not copy the audit entry.');
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 text-[11px] text-[#ff5a5f] hover:underline cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" /> Copy JSON
                                </button>
                              </div>
                              <pre className="font-mono text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap">
                                {JSON.stringify(
                                  {
                                    id: entry.id,
                                    module: entry.module,
                                    actionType: entry.resolvedType,
                                    actor: entry.actor,
                                    actorId: entry.actorId,
                                    summary: entry.action,
                                    details: entry.details || {},
                                    timestamp: entry.timestamp,
                                  },
                                  null,
                                  2
                                )}
                              </pre>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar matching image_2bdb85c8.png */}
        <div className="px-6 py-4 border-t border-[#1d1d26] flex items-center justify-between">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#8f8f9e] hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Previous
          </button>

          <span className="w-7 h-7 rounded-md bg-[#ff5a5f] text-white text-xs font-extrabold inline-flex items-center justify-center tabular-nums">
            {String(safePage).padStart(2, '0')}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#8f8f9e] hover:text-white disabled:opacity-40 cursor-pointer"
          >
            Next <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </SectionCard>

      {/* Custom Audit Filters Modal — 100% matching image_b6f2d3c8.png..image_095c5b3f.png */}
      <Modal
        open={filterOpen}
        title="Custom Audit Filters"
        onClose={() => setFilterOpen(false)}
        maxWidth="max-w-[420px]"
      >
        <div className="space-y-4">
          <div className="relative">
            <label className="block text-[11px] font-bold text-[#a4a4b4] mb-1.5">Filter by Action Type(s)</label>
            <button
              type="button"
              onClick={() => setDropdownOpen((v) => !v)}
              className="w-full h-11 px-4 rounded-xl bg-[#09090c] border border-[#22222b] text-left text-sm font-semibold text-white flex items-center justify-between cursor-pointer hover:border-[#ff4d52]/50"
            >
              <span className="truncate">
                {pendingActions.length === 0
                  ? 'All Action Types Selected'
                  : pendingActions.length === 1
                    ? pendingActions[0]
                    : `${pendingActions.length} Action Types Selected`}
              </span>
              <ChevronDown className="w-4 h-4 text-[#8c8c9b] shrink-0" />
            </button>

            {dropdownOpen && (
              <div className="mt-2 rounded-xl bg-[#0b0b0f] border border-[#242430] p-2.5 shadow-2xl space-y-2">
                <div className="relative">
                  <input
                    type="text"
                    value={actionSearch}
                    onChange={(e) => setActionSearch(e.target.value)}
                    placeholder="Search action types..."
                    className="w-full h-9 pl-3 pr-8 rounded-lg bg-[#111117] border border-[#22222d] text-xs text-white placeholder:text-[#6f6f7e] focus:border-[#ff4d52]/60 focus:outline-none"
                  />
                  <Search className="w-3.5 h-3.5 text-[#7c7c8a] absolute right-2.5 top-1/2 -translate-y-1/2" />
                </div>
                <div className="max-h-52 overflow-y-auto space-y-0.5 pr-1">
                  {visibleActionOptions.map((action) => {
                    const isAll = action === 'All Actions';
                    const active = isAll ? pendingActions.length === 0 : pendingActions.includes(action);
                    return (
                      <button
                        key={action}
                        type="button"
                        onClick={() => togglePendingAction(action)}
                        className={`w-full px-3 py-2 rounded-lg text-left text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                          active ? 'bg-[#1c1f29] text-white' : 'text-[#b4b4c4] hover:bg-white/[0.04]'
                        }`}
                      >
                        <span>{action}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#ff5a5f]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#a4a4b4] mb-1.5">Sort By</label>
            <select
              value={pendingSort}
              onChange={(e) => setPendingSort(e.target.value as 'date' | 'username' | 'actionType')}
              className="w-full h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="date">Date</option>
              <option value="username">Username</option>
              <option value="actionType">Action Type</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#a4a4b4] mb-1.5">Order</label>
            <select
              value={pendingOrder}
              onChange={(e) => setPendingOrder(e.target.value as 'desc' | 'asc')}
              className="w-full h-11 px-3.5 rounded-xl bg-[#09090c] border border-[#22222b] text-white text-sm focus:border-[#ff4d52]/65 focus:outline-none"
            >
              <option value="desc">Newest First</option>
              <option value="asc">Oldest First</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setPendingActions([]);
                setPendingSort('date');
                setPendingOrder('desc');
                setSelectedActions([]);
                setSortBy('date');
                setOrder('desc');
                setPage(1);
                setFilterOpen(false);
              }}
              className="h-11 rounded-xl bg-[#181820] hover:bg-[#24242f] border border-[#2a2a36] text-white text-xs font-bold cursor-pointer"
            >
              Reset All
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedActions(pendingActions);
                setSortBy(pendingSort);
                setOrder(pendingOrder);
                setPage(1);
                setFilterOpen(false);
              }}
              className="h-11 rounded-xl bg-[#ff5a5f] hover:bg-[#ff6d71] text-white text-xs font-bold cursor-pointer"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
