import { useState } from 'react';
import { TopBar } from './components/layout/TopBar';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { RightView } from './components/RightView';
import { AboutDialog } from './components/dialogs/AboutDialog';
import { UpdateDialog } from './components/dialogs/UpdateDialog';
import { SettingsDialog } from './components/dialogs/SettingsDialog';
import { ToastHost } from './components/common/Toast';
import { useApp } from './state/AppContext';
import styles from './styles/App.module.css';

export default function App() {
  const { refreshProviders } = useApp();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'model'>('general');

  return (
    <div className={styles.app}>
      <TopBar onAbout={() => setAboutOpen(true)} onUpdate={() => setUpdateOpen(true)} />
      <div className={styles.main}>
        <LeftSidebar
          onOpenSettings={() => {
            setSettingsTab('general');
            setSettingsOpen(true);
          }}
        />
        <RightView
          onOpenSettings={() => {
            setSettingsTab('model');
            setSettingsOpen(true);
          }}
        />
      </div>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
      <UpdateDialog open={updateOpen} onClose={() => setUpdateOpen(false)} />
      <SettingsDialog
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => {
          setSettingsOpen(false);
          // 设置页可能新增/删除/编辑了提供商，关闭时同步输入框的模型列表
          void refreshProviders();
        }}
      />
      <ToastHost />
    </div>
  );
}
