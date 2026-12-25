/**
 * 桌面客户端窗口桥接。
 *
 * 当前产品是 Web 预览，窗口的最小化 / 最大化 / 关闭由后续 PC 外壳（Electron / Tauri）
 * 注入到 `window.quickDesktop`；Web 环境下不存在该对象，顶栏因此不展示窗口控制按钮，
 * 也避免出现「点了最小化只弹提示、实际没生效」的假按钮。
 */

/** 桌面外壳需要实现的窗口控制契约。 */
export interface DesktopWindowBridge {
  /** 最小化窗口到任务栏。 */
  minimize: () => void;
  /** 切换最大化 / 还原，返回切换后的最大化状态。 */
  toggleMaximize: () => boolean;
  /** 关闭窗口（退出应用）。 */
  close: () => void;
  /** 可选：查询当前是否为最大化状态。 */
  isMaximized?: () => boolean;
}

declare global {
  interface Window {
    quickDesktop?: DesktopWindowBridge;
  }
}

/**
 * 取得桌面窗口桥。
 * 只有三个必选方法都存在时才视为可用，避免半成品外壳注入空对象导致按钮失效。
 */
export function getDesktopBridge(): DesktopWindowBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.quickDesktop;
  if (!bridge) return null;
  if (
    typeof bridge.minimize !== 'function' ||
    typeof bridge.toggleMaximize !== 'function' ||
    typeof bridge.close !== 'function'
  ) {
    return null;
  }
  return bridge;
}
