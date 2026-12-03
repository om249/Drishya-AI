"""Create or verify a PostgreSQL and private uploads backup bundle."""

import argparse
import hashlib
import json
import subprocess
import tarfile
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

FILES = ("database.dump", "resumes.tar.gz")


def digest(path: Path) -> str:
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def verify(bundle: Path) -> None:
    manifest = json.loads((bundle / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("format") != 1:
        raise ValueError("Unknown backup format.")
    for filename in FILES:
        if digest(bundle / filename) != manifest["sha256"].get(filename):
            raise ValueError(f"Backup checksum failed for {filename}.")
    subprocess.run(["pg_restore", "--list", str(bundle / FILES[0])], check=True, stdout=subprocess.DEVNULL)


def backup(bundle: Path, uploads: Path) -> None:
    if not uploads.is_dir() or bundle.exists() or bundle.resolve().is_relative_to(uploads.resolve()):
        raise ValueError("Use an existing upload directory and a new backup directory outside it.")
    with TemporaryDirectory(dir=bundle.parent) as staging:
        stage = Path(staging) / "bundle"
        stage.mkdir(mode=0o700)
        subprocess.run(["pg_dump", "--format=custom", "--no-owner", "--no-acl", "--file", str(stage / FILES[0])], check=True)
        with tarfile.open(stage / FILES[1], "w:gz", dereference=False) as archive:
            for child in sorted(uploads.iterdir()):
                archive.add(child, arcname=child.name, recursive=True, filter=regular_files)
        (stage / "manifest.json").write_text(json.dumps({
            "format": 1, "created_at": datetime.now(timezone.utc).isoformat(),
            "sha256": {filename: digest(stage / filename) for filename in FILES},
        }, indent=2) + "\n", encoding="utf-8")
        verify(stage)
        stage.rename(bundle)


def regular_files(member: tarfile.TarInfo) -> tarfile.TarInfo:
    if not (member.isdir() or member.isfile()):
        raise ValueError("The upload bundle must contain only directories and regular files.")
    return member


def unpack(bundle: Path, target: Path) -> None:
    verify(bundle)
    if target.exists():
        raise ValueError("Unpack to a new directory.")
    with TemporaryDirectory(dir=target.parent) as staging:
        stage = Path(staging) / "resumes"
        stage.mkdir(mode=0o700)
        with tarfile.open(bundle / FILES[1], "r:gz") as archive:
            archive.extractall(stage, filter=lambda member, path: tarfile.data_filter(regular_files(member), path))
        stage.rename(target)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    create = actions.add_parser("create", help="Create after pausing application writes")
    create.add_argument("bundle", type=Path)
    create.add_argument("--uploads", type=Path, required=True)
    check = actions.add_parser("verify")
    check.add_argument("bundle", type=Path)
    files = actions.add_parser("unpack-resumes")
    files.add_argument("bundle", type=Path)
    files.add_argument("--target", type=Path, required=True)
    args = parser.parse_args()
    if args.action == "create":
        backup(args.bundle, args.uploads)
    elif args.action == "verify":
        verify(args.bundle)
    else:
        unpack(args.bundle, args.target)
    print("Backup operation completed.")


if __name__ == "__main__":
    main()
