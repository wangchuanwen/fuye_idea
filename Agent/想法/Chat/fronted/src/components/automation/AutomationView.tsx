import { Icon } from '../common/Icon';
import styles from '../../styles/AutomationView.module.css';

export function AutomationView() {
  return (
    <section className={styles.wrap}>
      <div className={styles.icon}>
        <Icon name="bolt" size={26} />
      </div>
      <div className={styles.title}>自动化任务</div>
      <div className={styles.text}>
        自动化任务正在建设中，后续可在这里编排定时任务与工作流。
      </div>
      <span className={styles.badge}>二期功能</span>
    </section>
  );
}
