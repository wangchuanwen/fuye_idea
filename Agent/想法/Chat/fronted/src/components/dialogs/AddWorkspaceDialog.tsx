import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../state/AppContext';
import { Modal } from '../common/Modal';
import { Icon } from '../common/Icon';
import buttons from '../../styles/buttons.module.css';
import styles from '../../styles/AddWorkspaceDialog.module.css';

export function AddWorkspaceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addWorkspace } = useApp();
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const pickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setSubmitting(false);
    const input = pickerRef.current;
    if (input) {
      input.setAttribute('webkitdirectory', '');
      input.setAttribute('directory', '');
    }
  }, [open]);

  const handlePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const relative = file.webkitRelativePath || file.name;
    const folderName = relative.split('/')[0];
    if (folderName) setName(folderName);
    event.target.value = '';
  };

  const submit = async () => {
    const value = name.trim();
    if (!value || submitting) return;
    setSubmitting(true);
    await addWorkspace(value);
    setSubmitting(false);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="添加工作区"
      onClose={onClose}
      closeOnOverlay
      width={420}
      footer={
        <>
          <button className={buttons.secondary} onClick={onClose}>
            取消
          </button>
          <button className={buttons.primary} onClick={() => void submit()} disabled={!name.trim()}>
            创建工作区
          </button>
        </>
      }
    >
      <div className={styles.field}>
        <label className={styles.label} htmlFor="workspace-name">
          工作区文件夹
        </label>
        <div className={styles.inputRow}>
          <input
            id="workspace-name"
            className={styles.input}
            value={name}
            placeholder="选择文件夹或输入名称"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit();
            }}
            autoFocus
          />
          <button className={styles.pickButton} onClick={() => pickerRef.current?.click()}>
            <Icon name="folder" size={15} />
            选择文件夹
          </button>
        </div>
        <div className={styles.hint}>同名工作区已存在时将提示并保留原工作区。</div>
        <input
          ref={pickerRef}
          type="file"
          className={styles.hiddenInput}
          onChange={handlePick}
          tabIndex={-1}
        />
      </div>
    </Modal>
  );
}
