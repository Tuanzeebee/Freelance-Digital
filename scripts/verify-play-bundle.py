#!/usr/bin/env python3
"""Checks a release AAB against the Google Play rules in ADR-055.

usage: verify-play-bundle.py <app-release.aab> <merged AndroidManifest.xml>
       verify-play-bundle.py --self-test
"""
import io
import re
import struct
import sys
import zipfile

MIN_TARGET_SDK = 36
MIN_ALIGN = 16384
BANNED = (
    'READ_EXTERNAL_STORAGE',
    'READ_MEDIA_',
    'MANAGE_EXTERNAL_STORAGE',
    'REQUEST_INSTALL_PACKAGES',
    'QUERY_ALL_PACKAGES',
    'USE_FULL_SCREEN_INTENT',
    'SCHEDULE_EXACT_ALARM',
    'USE_EXACT_ALARM',
    'FOREGROUND_SERVICE',
)


def load_aligns(elf):
    """p_align of every PT_LOAD in a little-endian ELF64; [] for other files."""
    if elf[:4] != b'\x7fELF' or elf[4] != 2 or elf[5] != 1:
        return []
    phoff = struct.unpack_from('<Q', elf, 32)[0]
    phentsize, phnum = struct.unpack_from('<HH', elf, 54)
    aligns = []
    for i in range(phnum):
        at = phoff + i * phentsize
        if struct.unpack_from('<I', elf, at)[0] == 1:
            aligns.append(struct.unpack_from('<Q', elf, at + 48)[0])
    return aligns


def check(aab, merged_manifest):
    errors = []
    match = re.search(r'targetSdkVersion="(\d+)"', merged_manifest)
    if not match or int(match.group(1)) < MIN_TARGET_SDK:
        errors.append('targetSdkVersion below %d' % MIN_TARGET_SDK)

    permissions = re.findall(r'uses-permission[^>]*android:name="([^"]+)"', merged_manifest)
    for name in permissions:
        if any(word in name for word in BANNED):
            errors.append('banned permission in merged manifest: ' + name)

    with zipfile.ZipFile(aab) as bundle:
        # The bundle manifest is protobuf, but its strings are plain UTF-8.
        proto = bundle.read('base/manifest/AndroidManifest.xml')
        for word in BANNED:
            if word.encode() in proto:
                errors.append('banned permission in bundle manifest: ' + word)
        for name in bundle.namelist():
            if not name.endswith('.so'):
                continue
            for align in load_aligns(bundle.read(name)):
                if align < MIN_ALIGN:
                    errors.append('%s: p_align %d below %d' % (name, align, MIN_ALIGN))
                    break
    return errors


def _fake_elf(align):
    header = bytearray(64)
    header[:6] = b'\x7fELF\x02\x01'
    struct.pack_into('<Q', header, 32, 64)
    struct.pack_into('<HH', header, 54, 56, 1)
    segment = bytearray(56)
    struct.pack_into('<I', segment, 0, 1)
    struct.pack_into('<Q', segment, 48, align)
    return bytes(header + segment)


def _fake_aab(align, proto=b'android.permission.INTERNET'):
    out = io.BytesIO()
    with zipfile.ZipFile(out, 'w') as bundle:
        bundle.writestr('base/manifest/AndroidManifest.xml', proto)
        bundle.writestr('base/lib/arm64-v8a/libx.so', _fake_elf(align))
    out.seek(0)
    return out


def self_test():
    good = '<uses-sdk android:targetSdkVersion="36"/>'
    assert check(_fake_aab(16384), good) == []
    assert check(_fake_aab(4096), good)
    assert check(_fake_aab(16384), '<uses-sdk android:targetSdkVersion="35"/>')
    assert check(_fake_aab(16384, b'android.permission.READ_MEDIA_IMAGES'), good)
    banned = good + '<uses-permission android:name="android.permission.FOREGROUND_SERVICE_CAMERA"/>'
    assert check(_fake_aab(16384), banned)
    print('SELF TEST OK')


def main(argv):
    if argv[1:] == ['--self-test']:
        self_test()
        return 0
    if len(argv) != 3:
        print(__doc__)
        return 2
    with open(argv[2], encoding='utf-8') as f:
        errors = check(argv[1], f.read())
    for error in errors:
        print('ERROR: ' + error)
    if errors:
        return 1
    print('PLAY BUNDLE OK')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
