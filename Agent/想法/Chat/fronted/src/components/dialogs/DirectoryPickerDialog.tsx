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

/** 路径分段条超过该段数时折叠中间部分，只保留首段与末尾 4 段。 */
const MAX_BAR_SEGMENTS = 5;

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
 * 应用内「选择工作区文件夹」目录浏览器（原生对话框不可用时的备用面板）。
 *
 * 列表只列当前层级的子目录：单击选中并在路径分段条里显示它的路径，
 * 双击/回车进入，点「打开」把选中路径（或当前目录）交回调用方登记为工作区。
 * 路径分段条可点击回退到任意上级，点空白处可切换为文本输入直接粘贴绝对路径。
 */
export function DirectoryPickerDialog({
  open,
  onCancel,
  onConfirm,
}: DirectoryPickerDialogProps) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [showHidden, setShowHidden] = useState(false);
  const [typing, setTyping] = useState(false);
  const [draftPath, setDraftPath] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [createError, setCreateError] = useState('');
  const [nativeAvailable, setNativeAvailable] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);
  const [nativeSlow, setNativeSlow] = useState(false);
  const typingRef = useRef<HTMLInputElement | null>(null);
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
      setFilter('');
      setTyping(false);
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
    setTyping(false);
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

  const selected: DirEntry | null =
    selectedIndex >= 0 && selectedIndex < entries.length ? entries[selectedIndex] : null;
  const selectedPath = selected ? selected.path : '';
  const target = selectedPath || (listing ? listing.path : '');

  /** 分段条展示选中文件夹的路径；未选中时展示当前层级。 */
  const barPath = selectedPath || (listing ? listing.path : '');
  const crumbs = toCrumbs(barPath);
  const collapsed = crumbs.length > MAX_BAR_SEGMENTS;
  const tailCrumbs = collapsed ? crumbs.slice(-4) : crumbs.slice(1);
  const hiddenTitle = collapsed
    ? crumbs
        .slice(1, -4)
        .map((crumb) => crumb.label)
        .join(' / ')
    : '';

  useEffect(() => {
    if (typing) typingRef.current?.focus();
  }, [typing]);

  /** 进入文本输入态：预填当前路径，Windows 习惯在末尾留一个分隔符。 */
  const beginTyping = () => {
    if (loading) return;
    const base = barPath;
    setDraftPath(base && !/[\\/]$/.test(base) ? `${base}\\` : base);
    setTyping(true);
  };

  /** 提交输入的路径；网络路径在本地拦截，不发请求。 */
  const commitTyping = (raw: string) => {
    const value = raw.trim();
    setTyping(false);
    if (!value) {
      void load(null);
      return;
    }
    if (value.startsWith('\\\\') || value.startsWith('//')) {
      setError('暂不支持网络路径（\\\\server\\share），请先映射为本地驱动器（如 Z:）后再添加。');
      return;
    }
    void load(value);
  };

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

  const parentForCreate = target;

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
        <div className={styles.pathRow}>
          <div
            className={styles.pathBar}
            title={barPath || '此电脑'}
            onClick={() => {
              if (!typing) beginTyping();
            }}
          >
            {typing ? (
              <input
                ref={typingRef}
                className={styles.pathTyping}
                value={draftPath}
                placeholder="粘贴绝对路径后回车跳转"
                onChange={(event) => setDraftPath(event.target.value)}
                onBlur={() => setTyping(false)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    commitTyping(draftPath);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    setTyping(false);
                  }
                }}
              />
            ) : (
              <>
                <button
                  className={styles.crumbRoot}
                  title="此电脑"
                  aria-label="此电脑"
                  onClick={(event) => {
                    event.stopPropagation();
                    void load(null);
                  }}
                >
                  <Icon name="monitor" size={15} />
                </button>
                {collapsed && (
                  <>
                    <span className={styles.crumbArrow}>
                      <Icon name="chevronRight" size={12} />
                    </span>
                    <span className={styles.crumbEllipsis} title={hiddenTitle}>
                      …
                    </span>
                  </>
                )}
                {tailCrumbs.map((crumb, index) => (
                  <span key={`${crumb.path ?? 'root'}-${index}`} className={styles.crumbItem}>
                    <span className={styles.crumbArrow}>
                      <Icon name="chevronRight" size={12} />
                    </span>
                    <button
                      className={styles.crumb}
                      onClick={(event) => {
                        event.stopPropagation();
                        void load(crumb.path);
                      }}
                    >
                      {crumb.label}
                    </button>
                  </span>
                ))}
                <span className={styles.crumbArrow}>
                  <Icon name="chevronRight" size={12} />
                </span>
              </>
            )}
          </div>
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

        <div className={styles.browser}>
          <div className={styles.columnHeader}>
            {listing && listing.path ? listing.path : '此电脑'}
          </div>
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
