# pyinstaller --noconfirm taskflow-backend.spec
from importlib.util import find_spec

from PyInstaller.utils.hooks import collect_all, collect_submodules

datas = [("app/db/migrations", "app/db/migrations")]
binaries = []
hiddenimports = ["aiosqlite", "keyring.backends.macOS", "logging.config", *collect_submodules("app", filter=lambda name: ".tests" not in name)]

# IA local: solo si está instalada (requirements-mlx.txt).
if find_spec("mlx_lm"):
    for package in ("mlx", "mlx_lm"):
        package_datas, package_binaries, package_imports = collect_all(package)
        datas += package_datas
        binaries += package_binaries
        hiddenimports += package_imports

analysis = Analysis(["server.py"], pathex=["."], datas=datas, binaries=binaries, hiddenimports=hiddenimports, excludes=["pytest", "tkinter"])
pyz = PYZ(analysis.pure)
exe = EXE(pyz, analysis.scripts, exclude_binaries=True, name="taskflow-backend", console=True)
coll = COLLECT(exe, analysis.binaries, analysis.datas, name="taskflow-backend")
