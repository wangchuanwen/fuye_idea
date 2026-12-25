import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api/client';
import type { DirEntry, DirListing } from '../../api/types';
import { Icon } from '../common/Icon';
import { Modal } from '../common/Modal';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/DirectoryPickerDialog.module.css';

interface DirectoryPickerDialogProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: (path: string) => void;
}

/** 面包屑的一段；`path` 为 null 表示根层级（盘符 / 常用入口列表）。 */
interface Crumb {
  label: string;
  path: string | null;
}

/** 把绝对路径拆成可点击的面包屑；Windows 盘符单独成一段。 */
function toCrumbs(path: string): Crumb[] {
  const crumbs: Crumb[] = [{ label: '此电脑', path: null }];
  if (!path) return crumbs;
  const driveMatch = /^([a-zA-Z]:)[\\/]/.exec(path);
  const root = driveMatch ? `${driveMatch[1]}\\` : '/';
  crumbs.push({ label: driveMatch ? driveMatch[1] : '/', path: root });
  let cursor = root;
  path
    .slice(root.length)
    .split(/[\\/]/)
    .filter(Boolean)
    .forEach((segment) => {
      cursor = cursor.endsWith('\\') || cursor.endsWith('/')
        ? `${cursor}${segment}`
        : `${cursor}${driveMatch ? '\\' : '/'}${segment}`;
      crumbs.push({ label: segment, path: cursor });
    });
  return crumbs;
}

/**
 * 应用内「选择工作区文件夹」目录浏览器（对齐 DSH 的 browse 交互）。
 *
 * 左栏是当前层级的子目录，选中后在右栏预览下一层；双击/单击预览项进入，
 * 面包屑与路径输入框可直接跳转。只列目录、不读文件内容，选中的绝对路径
 * 交回调用方登记为工作区。
 */
export function DirectoryPickerDialog({
  open,
  onCancel,
  onConfirm,
}: DirectoryPickerDialogProps) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [preview, setPreview] = useState<DirListing | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [pathInput, setPathInput] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeSlow, setNativeSlow] = useState(false);
  const nativeProbed = useRef(false);
  const requestId = useRef(0);

  /** 加载某一层级；path 为 null 表示根层级。失败时保留当前列表并只在顶部提示。 */
  const load = useCallback(async (path: string | null) => {
    const id = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const data = await api.listDirectory(path ?? undefined);
      if (id !== requestId.current) return;
      setListing(data);
      setSelectedIndex(-1);
      setPreview(null);
      setFilter('');
      setPathInput(data.path);
      setCreating(false);
      setCreateError('');
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err.message : '无法读取该文件夹');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setShowHidden(false);
    setCreating(false);
    setNewName('');
    setCreateError('');
    void load(null);
  }, [open, load]);

  /** 只探测一次宿主能力：不支持原生对话框时不显示次要入口。 */
  useEffect(() => {
    if (!open || nativeProbed.current) return;
    nativeProbed.current = true;
    api
      .appInfo()
      .then((info) => setNativeAvailable(Boolean(info.supportsNativePicker)))
      .catch(() => setNativeAvailable(false));
  }, [open]);

  const entries = useMemo(() => {
    const keyword = filter.trim().toLowerCase();
    return (listing?.entries ?? []).filter(
      (entry) => (showHidden || !entry.hidden) && entry.name.toLowerCase().includes(keyword),
    );
  }, [listing, filter, showHidden]);

  const previewEntries = useMemo(
    () => (preview?.entries ?? []).filter((entry) => showHidden || !entry.hidden),
    [preview, showHidden],
  );

  const selected: DirEntry | null =
    selectedIndex >= 0 && selectedIndex < entries.length ? entries[selectedIndex] : null;
  const selectedPath = selected ? selected.path : '';
  const selectedLocked = selected ? selected.locked : false;

  useEffect(() => {
    if (!selectedPath || selectedLocked) {
      setPreview(null);
      setPreviewError(selectedLocked ? '无法访问该文件夹' : '');
      return;
    }
    let alive = true;
    setPreviewLoading(true);
    setPreviewError('');
    api
      .listDirectory(selectedPath)
      .then((data) => {
        if (alive) setPreview(data);
      })
      .catch(() => {
        if (!alive) return;
        setPreview(null);
        setPreviewError('无法访问该文件夹');
      })
      .finally(() => {
        if (alive) setPreviewLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selectedPath, selectedLocked]);

  /** 进入子目录；被系统保护/无权限的目录只提示，不改变当前层级。 */
  const enter = useCallback(
    async (entry: DirEntry) => {
      if (entry.locked) {
        setError(`无法访问「${entry.name}」`);
        return;
      }
      await load(entry.path);
    },
    [load],
  );

  const goUp = useCallback(() => {
    if (!listing || !listing.path) return;
    void load(listing.parent);
  }, [listing, load]);

  const handlePathSubmit = () => {
    const raw = pathInput.trim();
    if (raw.startsWith('\\\\') || raw.startsWith('//')) {
      setError('暂不支持网络路径（\\\\server\\share），请先映射为本地驱动器（如 Z:）后再添加。');
      return;
    }
    void load(raw ? raw : null);
  };

  /**
   * 原生通道：调用宿主系统对话框。任何失败都只提示并留在当前面板，
   * 绝不让主路径（应用内浏览）不可用；取消与超时静默处理。
   */
  const handleNativePick = async () => {
    if (nativeBusy) return;
    setNativeBusy(true);
    setNativeSlow(false);
    setError('');
    const slowTimer = window.setTimeout(() => setNativeSlow(true), 30000);
    try {
      const result = await api.pickWorkspaceFolderNative();
      if (result.path) {
        onConfirm(result.path);
        return;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : '无法打开系统对话框，请在上方选择文件夹',
      );
    } finally {
      window.clearTimeout(slowTimer);
      setNativeBusy(false);
      setNativeSlow(false);
    }
  };

  const parentForCreate = selectedPath || (listing ? listing.path : '');
  const target = parentForCreate;

  const submitCreate = async () => {
    if (!parentForCreate) {
      setCreateError('请先选中一个文件夹');
      return;
    }
    const name = newName.trim();
    if (!name) {
      setCreateError('请填写文件夹名称');
      return;
    }
    try {
      const created = await api.createDirectory(parentForCreate, name);
      setCreating(false);
      setNewName('');
      setCreateError('');
      await load(created.path);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : '新建文件夹失败');
    }
  };

  useEffect(() => {
    if (!open) return;
    const handle = (event: KeyboardEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, entries.length - 1));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, -1));
      } else if (event.key === 'Enter' && selected) {
        event.preventDefault();
        void enter(selected);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        goUp();
      }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [open, entries.length, selected, enter, goUp]);

  const crumbs = toCrumbs(listing ? listing.path : '');

  const footer = (
    <>
      <div className={styles.footerLeft}>
        <button
          className={`${styles.toggle} ${showHidden ? styles.toggleActive : ''}`}
          aria-pressed={showHidden}
          onClick={() => {
            setShowHidden((prev) => !prev);
            setSelectedIndex(-1);
          }}
        >
          <Icon name={showHidden ? 'check' : 'folder'} size={14} />
          显示隐藏项
        </button>
        <button
          className={styles.toggle}
          onClick={() => {
            setCreating(true);
            setNewName('');
            setCreateError('');
          }}
        >
          <Icon name="folderPlus" size={14} />
          新建文件夹
        </button>
        {nativeAvailable && (
          <button
            className={styles.toggle}
            disabled={nativeBusy}
            onClick={() => void handleNativePick()}
          >
            <Icon name="folder" size={14} />
            {nativeBusy ? '等待系统对话框…' : '用系统对话框选择'}
          </button>
        )}
      </div>
      <button className={buttons.secondary} onClick={onCancel}>
        取消
      </button>
      <button className={buttons.primary} disabled={!target || loading} onClick={() => onConfirm(target)}>
        打开
      </button>
    </>
  );

  return (
    <Modal
      open={open}
      title="选择工作区文件夹"
      onClose={onCancel}
      closeOnOverlay={false}
      width={680}
      footer={footer}
    >
      <div className={styles.picker}>
        <div className={styles.crumbs}>
          {crumbs.map((crumb, index) => (
            <span key={`${crumb.path === null ? 'root' : crumb.path}-${index}`} className={styles.crumbItem}>
              {index > 0 && <span className={styles.crumbSeparator}>/</span>}
              <button className={styles.crumb} onClick={() => void load(crumb.path)}>
                {crumb.label}
              </button>
            </span>
          ))}
        </div>

        <div className={styles.pathRow}>
          <input
            className={styles.pathInput}
            value={pathInput}
            placeholder="直接输入或粘贴绝对路径，回车跳转"
            onChange={(event) => setPathInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              handlePathSubmit();
            }}
          />
          <input
            className={styles.filterInput}
            value={filter}
            placeholder="过滤当前文件夹"
            onChange={(event) => {
              setFilter(event.target.value);
              setSelectedIndex(-1);
            }}
          />
        </div>

        {creating && (
          <div className={styles.createRow}>
            <input
              className={styles.newInput}
              value={newName}
              autoFocus
              placeholder={`在 ${parentForCreate || '当前文件夹'} 下新建文件夹`}
              onChange={(event) => {
                setNewName(event.target.value);
                setCreateError('');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void submitCreate();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  setCreating(false);
                  setNewName('');
                  setCreateError('');
                }
              }}
            />
            <button className={buttons.primary} onClick={() => void submitCreate()}>
              创建
            </button>
            <button
              className={buttons.ghost}
              onClick={() => {
                setCreating(false);
                setNewName('');
                setCreateError('');
              }}
            >
              取消
            </button>
          </div>
        )}

        {error && <p className={styles.error}>{error}</p>}
        {createError && <p className={styles.error}>{createError}</p>}

        <div className={styles.columns}>
          <div className={styles.column}>
            <div className={styles.columnHeader}>{listing && listing.path ? listing.path : '此电脑'}</div>
            <div className={styles.list}>
              {loading && <p className={styles.empty}>加载中…</p>}
              {!loading && entries.length === 0 && <p className={styles.empty}>没有子文件夹</p>}
              {!loading &&
                entries.map((entry, index) => (
                  <button
                    key={entry.path}
                    className={`${styles.row} ${index === selectedIndex ? styles.rowActive : ''} ${
                      entry.locked ? styles.rowLocked : ''
                    }`}
                    onClick={() => setSelectedIndex(index)}
                    onDoubleClick={() => void enter(entry)}
                  >
                    <span className={styles.rowIcon}>
                      <Icon name="folder" size={14} />
                    </span>
                    <span className={styles.rowName}>{entry.name}</span>
                  </button>
                ))}
            </div>
          </div>

          <div className={styles.column}>
            <div className={styles.columnHeader}>
              {selected ? selected.name : '选中文件夹后在此预览子项'}
            </div>
            <div className={styles.list}>
              {previewLoading && <p className={styles.empty}>加载中…</p>}
              {!previewLoading && !selected && <p className={styles.empty}>双击左侧文件夹进入</p>}
              {!previewLoading && selected && previewError && (
                <p className={styles.empty}>{previewError}</p>
              )}
              {!previewLoading && selected && !previewError && previewEntries.length === 0 && (
                <p className={styles.empty}>没有子文件夹</p>
              )}
              {!previewLoading &&
                selected &&
                !previewError &&
                previewEntries.map((entry) => (
                  <button key={entry.path} className={styles.row} onClick={() => void enter(entry)}>
                    <span className={styles.rowIcon}>
                      <Icon name="folder" size={14} />
                    </span>
                    <span className={styles.rowName}>{entry.name}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>

        <p className={styles.hint}>将添加：{target || '请选择一个文件夹'}</p>
        {nativeSlow && (
          <p className={styles.hint}>
            对话框未出现？它可能在其它窗口后面，请按 Alt+Tab 查看。
          </p>
        )}
      </div>
    </Modal>
  );
}
