import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { FileContent, FileListResult } from '../../api/types';
import { Icon } from '../common/Icon';
import { FileTree } from './FileTree';
import { FilePreview } from './FilePreview';
import styles from '../../styles/FilesView.module.css';

interface FilesViewProps {
  workspaceId: string;
  workspaceName: string;
  refreshKey: number;
}

export function FilesView({ workspaceId, workspaceName, refreshKey }: FilesViewProps) {
  const [data, setData] = useState<FileListResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<FileContent | null>(null);
  const [selectedName, setSelectedName] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await api.listFiles(workspaceId);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件加载失败');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    setSelected(null);
    void load();
  }, [load, refreshKey]);

  const openFile = async (path: string, name: string) => {
    try {
      const content = await api.readFile(workspaceId, path);
      setSelected(content);
      setSelectedName(name);
    } catch (err) {
      setError(err instanceof Error ? err.message : '文件读取失败');
    }
  };

  return (
    <aside className={styles.panel}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <span className={styles.title}>文件</span>
          <button className={styles.iconButton} onClick={() => void load()} title="刷新" aria-label="刷新">
            <Icon name="refresh" size={14} />
          </button>
        </div>
        <div className={styles.workspace} title={data?.root ?? workspaceName}>
          <Icon name="folder" size={12} />
          {workspaceName}
        </div>
      </header>

      <div className={styles.body}>
        {selected ? (
          <FilePreview
            file={selected}
            name={selectedName}
            onBack={() => setSelected(null)}
          />
        ) : loading && !data ? (
          <div className={styles.hint}>加载中…</div>
        ) : error ? (
          <div className={styles.hint}>{error}</div>
        ) : data && data.nodes.length === 0 ? (
          <div className={styles.hint}>目录为空</div>
        ) : data ? (
          <FileTree
            nodes={data.nodes}
            onOpenFile={(path, name) => void openFile(path, name)}
          />
        ) : null}
      </div>
    </aside>
  );
}
