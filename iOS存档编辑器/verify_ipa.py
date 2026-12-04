"""Verify a device IPA, its Mach-O code pages, and sealed bundle resources using the standard library."""
import hashlib
import plistlib
import stat
import struct
import sys
from pathlib import Path
from zipfile import ZipFile


def verify(path):
    with ZipFile(path) as archive:
        assert archive.testzip() is None
        prefix = "Payload/OWEMEditor.app/"
        assert all(name == "Payload/" or name.startswith(prefix) for name in archive.namelist())
        info_bytes = archive.read(prefix + "Info.plist")
        info = plistlib.loads(info_bytes)
        exe = archive.getinfo(prefix + info["CFBundleExecutable"])
        assert stat.S_IMODE(exe.external_attr >> 16) == 0o755
        assert info["MinimumOSVersion"] == "16.0" and info["CFBundleSupportedPlatforms"] == ["iPhoneOS"]
        assert info["UILaunchScreen"] == {}
        binary = archive.read(exe)
        magic, cpu, _, kind, count, _, flags, _ = struct.unpack_from("<IiiIIIII", binary)
        assert (magic, cpu, kind) == (0xfeedfacf, 0x100000c, 2) and flags & 0x200000
        position = 32
        libraries, commands = [], set()
        signature = None
        for _ in range(count):
            cmd, length = struct.unpack_from("<II", binary, position)
            assert length >= 8 and position + length <= len(binary)
            entry = binary[position:position+length]
            commands.add(cmd)
            if cmd == 0x32:  # LC_BUILD_VERSION, PLATFORM_IOS (not SIMULATOR)
                platform, minimum = struct.unpack_from("<II", entry, 8)
                assert (platform, minimum) == (2, 16 << 16)
            elif cmd in (0xc, 0x80000018, 0x8000001f):
                name_at, = struct.unpack_from("<I", entry, 8)
                libraries.append(entry[name_at:].split(b"\0")[0].decode())
            elif cmd == 0x1d:
                offset, size = struct.unpack_from("<II", entry, 8)
                signature = binary[offset:offset+size]
            position += length
        assert 0x32 in commands and 0x80000028 in commands and signature
        assert all("/PrivateFrameworks/" not in name for name in libraries)
        for expected in ("Foundation","UIKit","UniformTypeIdentifiers","WebKit"):
            assert any(name.endswith("/" + expected) for name in libraries)
        magic, total, slots = struct.unpack_from(">III", signature)
        assert magic == 0xfade0cc0 and total <= len(signature)
        manifest_bytes = archive.read(prefix + "_CodeSignature/CodeResources")
        found_directory = False
        for i in range(slots):
            slot, off = struct.unpack_from(">II", signature, 12+8*i)
            if slot != 0:
                continue
            cd = signature[off:]
            magic, size, _, cd_flags, hashes, identifier, special, pages, limit = struct.unpack_from(">9I", cd)
            hash_size, hash_type, _, page_exp = struct.unpack_from("4B", cd, 36)
            assert magic == 0xfade0c02 and size <= len(cd) and cd_flags & 2
            assert (hash_size, hash_type) == (32, 2) and special >= 3
            assert cd[identifier:cd.index(b"\0",identifier)].decode() == info["CFBundleIdentifier"]
            page_size = 1 << page_exp
            for j in range(pages):
                block = binary[j*page_size:min((j+1)*page_size,limit)]
                assert hashlib.sha256(block).digest() == cd[hashes+j*32:hashes+(j+1)*32]
            assert hashlib.sha256(info_bytes).digest() == cd[hashes-32:hashes]
            assert hashlib.sha256(manifest_bytes).digest() == cd[hashes-96:hashes-64]
            found_directory = True
        assert found_directory
        sealed = plistlib.loads(manifest_bytes)["files2"]
        content_files = {n[len(prefix):] for n in archive.namelist() if n.startswith(prefix) and not n.endswith("/")}
        assert content_files == set(sealed) | {"Info.plist", info["CFBundleExecutable"], "_CodeSignature/CodeResources"}
        assert "Web/editor.html" in sealed
        for name, row in sealed.items():
            assert hashlib.sha256(archive.read(prefix + name)).digest() == row["hash2"], name
    return info["CFBundleIdentifier"], len(sealed), hashlib.sha256(path.read_bytes()).hexdigest()


if __name__ == "__main__":
    print(*verify(Path(sys.argv[1])), sep="\n")
