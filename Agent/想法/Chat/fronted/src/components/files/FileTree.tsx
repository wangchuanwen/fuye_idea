import { useState } from 'react';
import type { FileNode } from '../../api/types';
import { Icon } from '../common/Icon';
import styles from '../../styles/FileTree.module.css';

interface FileTreeProps {
  nodes: FileNode[];
  onOpenFile: (path: string, name: string) => void;
  depth?: number;
}

export function FileTree({ nodes, onOpenFile, depth = 0 }: FileTreeProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  return (
    <div className={styles.tree}>
      {nodes.map((node) => {
        const isOpen = expanded[node.path] ?? depth === 0;
        return (
          <div key={node.path}>
            <button
              className={styles.row}
              style={{ paddingLeft: 10 + depth * 14 }}
              onClick={() => {
                if (node.isDir) {
                  setExpanded((prev) => ({ ...prev, [node.path]: !isOpen }));
                } else {
                  onOpenFile(node.path, node.name);
                }
              }}
              title={node.path}
            >
              <span className={styles.icon}>
                {node.isDir ? (
                  <Icon name={isOpen ? 'chevronDown' : 'chevronRight'} size={11} />
                ) : (
                  <span className={styles.dotPlaceholder} />
                )}
              </span>
              <Icon name={node.isDir ? 'folder' : 'file'} size={14} className={styles.kindIcon} />
              <span className={styles.name}>{node.name}</span>
              {!node.isDir && node.size > 0 && (
                <span className={styles.size}>{formatSize(node.size)}</span>
              )}
            </button>
            {node.isDir && isOpen && node.children.length > 0 && (
              <FileTree nodes={node.children} onOpenFile={onOpenFile} depth={depth + 1} />
            )}
            {node.isDir && isOpen && node.children.length === 0 && (
              <div className={styles.empty} style={{ paddingLeft: 46 + depth * 14 }}>
                空目录
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}
