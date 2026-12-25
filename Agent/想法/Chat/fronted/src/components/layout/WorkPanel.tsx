import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { SessionSummary, Workspace } from '../../api/types';
import { useApp } from '../../state/AppContext';
import { Icon } from '../common/Icon';
import { WorkspaceGroup } from './WorkspaceGroup';
import { DeleteWorkspaceDialog } from '../dialogs/DeleteWorkspaceDialog';
import { DirectoryPickerDialog } from '../dialogs/DirectoryPickerDialog';
import { RenameDialog } from '../dialogs/RenameDialog';
import { ConfirmDialog } from '../dialogs/ConfirmDialog';
import styles from '../../styles/WorkPanel.module.css';

export function WorkPanel() {
  const {
    workspaces,
    sessions,
    activeSession,
    expanded,
    toggleExpand,
    openSession,
    startNewSession,
    addWorkspaceByPath,
    renameWorkspace,
    removeWorkspace,
    revealWorkspace,
    renameSession,
    removeSession,
    notify,
  } = useApp();

  const [searchMode, setSearchMode] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SessionSummary[] | null>(null);
  const [searching, setSearching] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchRowRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [renameTarget, setRenameTarget] = useState<Workspace | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Workspace | null>(null);
  const [sessionRenameTarget, setSessionRenameTarget] = useState<SessionSummary | null>(null);
  const [sessionDeleteTarget, setSessionDeleteTarget] = useState<SessionSummary | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addingWorkspace, setAddingWorkspace] = useState(false);
  const nativeSupport = useRef<boolean | null>(null);

  useEffect(() => {
    if (!searchMode) return;
    inputRef.current?.focus();
  }, [searchMode]);

  /**
   * 添加工作区：优先直接打开宿主系统的原生「选择文件夹」对话框（最贴近 Windows 习惯）；
   * 平台不支持或调用失败时回退到应用内目录浏览器。只登记路径，不复制、不上传。
   */
  const handleAddWorkspace = async () => {
    if (addingWorkspace) return;
    if (nativeSupport.current === null) {
      try {
        const info = await api.appInfo();
        nativeSupport.current = Boolean(info.supportsNativePicker);
      } catch {
        nativeSupport.current = false;
      }
    }
    if (!nativeSupport.current) {
      setPickerOpen(true);
      return;
    }
    setAddingWorkspace(true);
    const slowTimer = window.setTimeout(
      () => notify('系统对话框可能在其它窗口后面，请按 Alt+Tab 查看。', 'info'),
      30000,
    );
    try {
      const result = await api.pickWorkspaceFolderNative();
      if (result.path) await handleDirectoryPicked(result.path);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : '无法打开系统对话框，已切换为应用内选择面板',
        'error',
      );
      setPickerOpen(true);
    } finally {
      window.clearTimeout(slowTimer);
      setAddingWorkspace(false);
    }
  };

  /** 目录浏览器确认后：登记路径并在新区块里开一个新会话，右侧文件区直接显示该目录内容。 */
  const handleDirectoryPicked = async (path: string) => {
    setPickerOpen(false);
    const created = await addWorkspaceByPath(path);
    if (created) await startNewSession(created.id);
  };

  useEffect(() => {
    if (!searchMode) return;
    const handle = (event: MouseEvent) => {
      if (searchRowRef.current && searchRowRef.current.contains(event.target as Node)) return;
      if (query.trim().length > 0) return;
      setSearchMode(false);
      setResults(null);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [searchMode, query]);

  useEffect(() => {
    if (!searchMode) return;
    const keyword = query.trim();
    if (!keyword) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const list = await api.searchSessions(keyword);
        setResults(list);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [query, searchMode]);

  const closeSearch = () => {
    setSearchMode(false);
    setQuery('');
    setResults(null);
  };

  return (
    <div className={styles.wrap} ref={panelRef}>
      <div className={styles.headerRow}>
        {searchMode ? (
          <div className={styles.searchRow} ref={searchRowRef}>
            <input
              ref={inputRef}
              className={styles.searchInput}
              placeholder="搜索会话名称"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button className={styles.searchClose} onClick={closeSearch} aria-label="关闭搜索">
              <Icon name="close" size={14} />
            </button>
          </div>
        ) : (
          <>
            <span className={styles.title}>工作区</span>
            <div className={styles.headerActions}>
              <button
                className={styles.iconButton}
                title="搜索会话"
                aria-label="搜索会话"
                onClick={() => setSearchMode(true)}
              >
                <Icon name="search" size={15} />
              </button>
              <button
                className={styles.iconButton}
                title={addingWorkspace ? '正在等待系统对话框…' : '添加工作区'}
                aria-label="添加工作区"
                disabled={addingWorkspace}
                onClick={() => void handleAddWorkspace()}
              >
                <Icon name="folderPlus" size={16} />
              </button>
            </div>
          </>
        )}
      </div>

      <div className={styles.content}>
        {searchMode ? (
          searching && results === null ? (
            <div className={styles.hint}>搜索中…</div>
          ) : results && results.length === 0 ? (
            <div className={styles.hint}>无匹配会话</div>
          ) : results ? (
            <div className={styles.results}>
              {results.map((item) => (
                <button
                  key={item.id}
                  className={styles.result}
                  onClick={() => {
                    void openSession(item.id);
                    closeSearch();
                  }}
                >
                  <span className={styles.resultTitle}>{item.title}</span>
                  <span className={styles.resultFolder}>{item.workspaceName}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className={styles.hint}>输入会话名称开始搜索</div>
          )
        ) : (
          workspaces
            .filter((ws) => !ws.isUngrouped || (sessions[ws.id]?.length ?? 0) > 0)
            .map((workspace) => (
            <WorkspaceGroup
              key={workspace.id}
              workspace={workspace}
              sessions={sessions[workspace.id] ?? []}
              expanded={expanded[workspace.id] ?? true}
              activeSessionId={activeSession?.id ?? null}
              onToggle={() => toggleExpand(workspace.id)}
              onOpenSession={(id) => void openSession(id)}
              onNewSession={() => void startNewSession(workspace.id)}
              onRenameWorkspace={() => setRenameTarget(workspace)}
              onReveal={() => void revealWorkspace(workspace.id)}
              onDeleteWorkspace={() => setDeleteTarget(workspace)}
              onRenameSession={(session) => setSessionRenameTarget(session)}
              onDeleteSession={(session) => setSessionDeleteTarget(session)}
            />
          ))
        )}
      </div>

      <DirectoryPickerDialog
        open={pickerOpen}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(path) => void handleDirectoryPicked(path)}
      />

      <RenameDialog
        open={renameTarget !== null}
        title="重命名工作区"
        label="工作区名称"
        initialValue={renameTarget?.name ?? ''}
        onClose={() => setRenameTarget(null)}
        validate={(value) =>
          workspaces.some((item) => item.id !== renameTarget?.id && item.name === value)
            ? `已存在名为“${value}”的工作区。`
            : null
        }
        onSubmit={(value) =>
          renameTarget ? renameWorkspace(renameTarget.id, value) : Promise.resolve(false)
        }
      />

      <DeleteWorkspaceDialog
        open={deleteTarget !== null}
        workspace={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={(keep) => {
          if (deleteTarget) void removeWorkspace(deleteTarget.id, keep);
          setDeleteTarget(null);
        }}
      />

      <RenameDialog
        open={sessionRenameTarget !== null}
        title="重命名会话"
        label="会话标题"
        initialValue={sessionRenameTarget?.title ?? ''}
        onClose={() => setSessionRenameTarget(null)}
        onSubmit={(value) =>
          sessionRenameTarget ? renameSession(sessionRenameTarget.id, value) : Promise.resolve(false)
        }
      />

      <ConfirmDialog
        open={sessionDeleteTarget !== null}
        title="删除会话"
        description={`确认删除会话“${sessionDeleteTarget?.title ?? ''}”？删除后无法恢复。`}
        confirmText="删除会话"
        danger
        onClose={() => setSessionDeleteTarget(null)}
        onConfirm={() => {
          if (sessionDeleteTarget) void removeSession(sessionDeleteTarget.id);
          setSessionDeleteTarget(null);
        }}
      />
    </div>
  );
}
