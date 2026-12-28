"""Export only runnable code and the fictitious sample set, never local libraries."""

from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

root = Path(__file__).resolve().parents[1]
files = [
    ".gitignore",
    ".prettierrc.json",
    "Readme.md",
    "index.html",
    "package.json",
    "package-lock.json",
    "pyproject.toml",
    "requirements.txt",
    "tsconfig.json",
    "vite.config.js",
    "启动拾帧.command",
    "scripts/python",
    "scripts/setup",
    "scripts/render.swift",
    "docs/验证记录.md",
]
for pattern in (
    "src/*.tsx",
    "src/*.ts",
    "src/*.css",
    "public/*.svg",
    "scripts/*.py",
    "server/*.py",
    "tests/*.py",
    "dist/index.html",
    "dist/*.svg",
    "dist/assets/*.css",
    "dist/assets/*.js",
    "samples/*.png",
    "samples/*.json",
):
    files.extend(str(f.relative_to(root)) for f in sorted(root.glob(pattern)))
with ZipFile(root / "拾帧-Demo.zip", "w", compression=ZIP_DEFLATED) as package:
    for name in files:
        package.write(root / name, "拾帧-Demo/" + name)
print(f"打包完成，共 {len(files)} 个文件")
