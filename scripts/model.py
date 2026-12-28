"""Download a pinned, checksum-verified Chinese CLIP snapshot. No user data is sent."""

from hashlib import file_digest
from pathlib import Path
from subprocess import run

DIR = Path(__file__).resolve().parents[1] / "models" / "chinese-clip"
REVISION = "36e679e65c2a2fead755ae21162091293ad37834"
DIGESTS = {
    "config.json": "97850313ab34f4fdeed3a7886b4db8b209a842a48d1cbda079abd071d12c7a2f",
    "preprocessor_config.json": "0e00af244b402c34f92898e2ba68359762ad3788e087b2a0e4d575512f388ea9",
    "vocab.txt": "45bbac6b341c319adc98a532532882e91a9cefc0329aa57bac9ae761c27b291c",
    "pytorch_model.bin": "7b7b583c210c867410bc6bdb8a55fe14eec62999e0a9ea31ff222dc501f9cfbe",
}


def verified(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as f:
        return file_digest(f, "sha256").hexdigest() == digest


if __name__ == "__main__":
    DIR.mkdir(parents=True, exist_ok=True)
    for name, digest in DIGESTS.items():
        file = DIR / name
        if verified(file, digest):
            continue
        part = DIR / (name + ".part")
        if not verified(part, digest):
            run(
                [
                    "curl",
                    "-fL",
                    "--retry",
                    "3",
                    "-o",
                    str(part),
                    f"https://huggingface.co/OFA-Sys/chinese-clip-vit-base-patch16/resolve/{REVISION}/{name}",
                ],
                check=True,
            )
        if not verified(part, digest):
            raise ValueError(f"{name} 校验失败")
        part.replace(file)
    print("Chinese CLIP · 文件校验通过")
