import type { FileContent } from '../../api/types';
import { Icon } from '../common/Icon';
import styles from '../../styles/FilePreview.module.css';

interface FilePreviewProps {
  file: FileContent;
  name: string;
  onBack: () => void;
}

export function FilePreview({ file, name, onBack }: FilePreviewProps) {
  return (
    <div className={styles.preview}>
      <div className={styles.header}>
        <button className={styles.back} onClick={onBack} title="返回文件列表" aria-label="返回">
          <Icon name="chevronRight" size={14} className={styles.backIcon} />
        </button>
        <span className={styles.name} title={file.path}>
          {name}
        </span>
      </div>
      <div className={styles.body}>
        {file.binary ? (
          <div className={styles.hint}>二进制文件，暂不支持预览</div>
        ) : file.tooLarge ? (
          <div className={styles.hint}>文件较大，暂不支持预览</div>
        ) : (
          <pre className={styles.code}>{file.content}</pre>
        )}
      </div>
      <div className={styles.path}>{file.path}</div>
    </div>
  );
}
