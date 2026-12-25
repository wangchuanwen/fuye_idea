"""Windows 原生「选择文件夹」对话框（现代 IFileOpenDialog）。

与已移除的旧实现（PowerShell + .NET `FolderBrowserDialog`）的关键差别：
1. 用 Vista 以后的 `IFileOpenDialog`（DirectUI），带导航窗格、面包屑、搜索；
2. 进程启动后立刻声明 per-monitor-v2 DPI 感知，避免高缩放下位图拉伸发虚；
3. 作为独立子进程运行（COM 需要 STA，且 `Show()` 会阻塞调用线程），
   取消/超时由父进程终止子进程，屏幕上不会留下孤儿对话框。

命令行约定（父进程依赖）：
    退出码 0 + stdout 输出绝对路径 → 用户选中
    退出码 1                        → 用户取消
    其他                            → 异常（stderr 有原因）
    `--selftest`                    → 只验证 COM 对象与选项设置，不显示对话框
"""

import ctypes
import sys

_FOS_PICKFOLDERS = 0x20
_FOS_FORCEFILESYSTEM = 0x40
_FOS_PATHMUSTEXIST = 0x800
_FOS_NOCHANGEDIR = 0x8

_SIGDN_FILESYSPATH = 0x80058000
_ERROR_CANCELLED = 0x800704C7
_CLSID_FILE_OPEN_DIALOG = "{DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7}"

_DIALOG_TITLE = "选择工作区文件夹"


def available() -> bool:
    """当前环境是否能弹出原生对话框：仅 Windows 且 comtypes 可导入。"""
    if not sys.platform.startswith("win"):
        return False
    try:
        import comtypes  # noqa: F401
    except ImportError:
        return False
    return True


def _enable_per_monitor_dpi() -> None:
    """声明 per-monitor-v2 DPI 感知：不声明的话缩放屏上会被系统位图拉伸而发虚。"""
    try:
        # -4 = DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2（Win10 1703+）
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
        return
    except (AttributeError, OSError):
        pass
    try:
        ctypes.windll.user32.SetProcessDPIAware()
    except (AttributeError, OSError):
        pass


def _build_dialog():
    """创建并配置 IFileOpenDialog（文件夹拾取模式），返回未 Show 的对话框。"""
    from ctypes import POINTER, c_int, c_uint, c_void_p, c_wchar_p

    import comtypes
    import comtypes.client
    import comtypes.gen  # noqa: F401 - comtypes 延迟初始化 gen，CreateObject 依赖它已就绪
    from comtypes import COMMETHOD, GUID, HRESULT, IUnknown

    class IModalWindow(IUnknown):
        _iid_ = GUID("{b4db1657-70d7-485e-8e3e-6fcb5a5c1802}")
        _methods_ = (
            COMMETHOD([], HRESULT, "Show", (["in"], c_void_p, "hwndOwner")),
        )

    class IShellItem(IUnknown):
        _iid_ = GUID("{43826d1e-e718-42ee-bc55-a1e261c37bfe}")
        _methods_ = (
            COMMETHOD(
                [], HRESULT, "BindToHandler",
                (["in"], c_void_p, "pbc"),
                (["in"], c_void_p, "bhid"),
                (["in"], c_void_p, "riid"),
                (["out"], POINTER(c_void_p), "ppv"),
            ),
            COMMETHOD([], HRESULT, "GetParent", (["out"], POINTER(c_void_p), "ppsi")),
            COMMETHOD(
                [], HRESULT, "GetDisplayName",
                (["in"], c_int, "sigdnName"),
                (["out"], POINTER(c_wchar_p), "ppszName"),
            ),
            COMMETHOD(
                [], HRESULT, "GetAttributes",
                (["in"], c_uint, "sfgaoMask"),
                (["out"], POINTER(c_uint), "psfgaoAttribs"),
            ),
            COMMETHOD(
                [], HRESULT, "Compare",
                (["in"], c_void_p, "psi"),
                (["in"], c_uint, "hint"),
                (["out"], POINTER(c_int), "piOrder"),
            ),
        )

    class IFileDialog(IModalWindow):
        _iid_ = GUID("{42f85136-db7e-439c-85f1-e4075d135fc8}")
        _methods_ = (
            COMMETHOD([], HRESULT, "SetFileTypes", (["in"], c_uint, "cFileTypes"), (["in"], c_void_p, "rgFilterSpec")),
            COMMETHOD([], HRESULT, "SetFileTypeIndex", (["in"], c_uint, "iFileType")),
            COMMETHOD([], HRESULT, "GetFileTypeIndex", (["out"], POINTER(c_uint), "piFileType")),
            COMMETHOD([], HRESULT, "Advise", (["in"], c_void_p, "pfde"), (["out"], POINTER(c_uint), "pdwCookie")),
            COMMETHOD([], HRESULT, "Unadvise", (["in"], c_uint, "dwCookie")),
            COMMETHOD([], HRESULT, "SetOptions", (["in"], c_uint, "fos")),
            COMMETHOD([], HRESULT, "GetOptions", (["out"], POINTER(c_uint), "pfos")),
            COMMETHOD([], HRESULT, "SetDefaultFolder", (["in"], c_void_p, "psi")),
            COMMETHOD([], HRESULT, "SetFolder", (["in"], c_void_p, "psi")),
            COMMETHOD([], HRESULT, "GetFolder", (["out"], POINTER(c_void_p), "ppsi")),
            COMMETHOD([], HRESULT, "GetCurrentSelection", (["out"], POINTER(c_void_p), "ppsi")),
            COMMETHOD([], HRESULT, "SetFileName", (["in"], c_wchar_p, "pszName")),
            COMMETHOD([], HRESULT, "GetFileName", (["out"], POINTER(c_wchar_p), "pszName")),
            COMMETHOD([], HRESULT, "SetTitle", (["in"], c_wchar_p, "pszTitle")),
            COMMETHOD([], HRESULT, "SetOkButtonLabel", (["in"], c_wchar_p, "pszText")),
            COMMETHOD([], HRESULT, "SetFileNameLabel", (["in"], c_wchar_p, "pszLabel")),
            COMMETHOD([], HRESULT, "GetResult", (["out"], POINTER(POINTER(IShellItem)), "ppsi")),
        )

    class IFileOpenDialog(IFileDialog):
        _iid_ = GUID("{d57c7288-d4ad-4768-be02-9d969532d960}")
        _methods_ = (
            COMMETHOD([], HRESULT, "GetResults", (["out"], POINTER(c_void_p), "ppenum")),
            COMMETHOD([], HRESULT, "GetSelectedItems", (["out"], POINTER(c_void_p), "ppsai")),
        )

    dialog = comtypes.client.CreateObject(
        GUID(_CLSID_FILE_OPEN_DIALOG),
        interface=IFileOpenDialog,
    )
    options = dialog.GetOptions()
    dialog.SetOptions(
        options | _FOS_PICKFOLDERS | _FOS_FORCEFILESYSTEM | _FOS_PATHMUSTEXIST | _FOS_NOCHANGEDIR
    )
    dialog.SetTitle(_DIALOG_TITLE)
    return dialog, IShellItem, comtypes


def _selftest() -> int:
    """只验证 COM 对象能创建、选项能设置（不弹窗），用于安装后自检。"""
    _enable_per_monitor_dpi()
    try:
        dialog, _, _ = _build_dialog()
    except Exception as exc:  # noqa: BLE001 - 自检需要把任何失败都报告出来
        print(f"selftest failed: {exc}", file=sys.stderr)
        return 2
    options = dialog.GetOptions()
    missing = [
        name
        for name in ("Show", "GetResult", "SetTitle", "SetOptions", "GetOptions")
        if not hasattr(dialog, name)
    ]
    if missing:
        print(f"selftest missing methods: {missing}", file=sys.stderr)
        return 2
    ok = bool(options & _FOS_PICKFOLDERS) and bool(options & _FOS_FORCEFILESYSTEM)
    print("selftest ok" if ok else f"selftest options mismatch: {options:x}")
    return 0 if ok else 2


def pick_folder() -> str | None:
    """显示对话框并返回选中目录的绝对路径；用户取消返回 None。"""
    _enable_per_monitor_dpi()
    dialog, _, comtypes = _build_dialog()
    try:
        dialog.Show(None)
    except comtypes.COMError as exc:
        if (int(exc.hresult) & 0xFFFFFFFF) == _ERROR_CANCELLED:
            return None
        raise
    item = dialog.GetResult()
    if item is None:
        return None
    path = item.GetDisplayName(_SIGDN_FILESYSPATH)
    return str(path) if path else None


def main(argv: list[str]) -> int:
    """子进程入口：stdout 只输出路径，避免父进程解析到多余文本。"""
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except (AttributeError, OSError):
        pass

    if "--selftest" in argv:
        return _selftest()

    try:
        picked = pick_folder()
    except Exception as exc:  # noqa: BLE001 - 父进程按退出码与 stderr 判定失败
        print(str(exc), file=sys.stderr)
        return 2
    if not picked:
        return 1
    print(picked)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
