#!/usr/bin/env bash
# ai-service runtime artifacts (similarity index, pricing models, vi->en model, NSFW model, multilingual
# SBERT for Vietnamese matching), versioned as
# GitHub releases of this repo and pinned by services/ai-service/artifacts.lock (sha256 of the
# bundle and of every file). The ai-service image is built ONLY from a fetched, verified copy
# (build context "ai-artifacts"); the Dockerfile re-checks it against the lock of the same commit.
#
#   scripts/ai-artifacts.sh fetch [dir]      download the locked release into dir (default
#                                            .artifacts/ai-service) unless it already verifies
#   scripts/ai-artifacts.sh verify [dir]     check dir against the lock
#   scripts/ai-artifacts.sh pack <version>   new version from this working copy + pinned HF
#                                            revisions; writes the tar and a new lock
#   scripts/ai-artifacts.sh publish          create the release named in the lock, upload the
#                                            tar, then fetch it back and verify
#
# fetch/publish use the GitHub CLI (gh auth login; GH_TOKEN in CI): the repo is private.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SVC="$ROOT/services/ai-service"
LOCK="$SVC/artifacts.lock"
WORK="$ROOT/.artifacts"
DEST_DEFAULT="$WORK/ai-service"

# vi->en model, pinned by commit AND sha256: config/tokenizer from main, weights from HF's
# safetensors conversion (refs/pr/3) — the files transformers loaded when the matching baseline
# was recorded (2026-10-27). "<revision> <sha256> <file>"; any source must produce these bytes.
HF_REPO="Helsinki-NLP/opus-mt-vi-en"
HF_PINS="
c8d2853e77f5fae31124d993e0b35176b1c8914e 190952e8f4572e178fcadb653ed67d6fbd5a576e411b1e69b5628f3a287d40e4 config.json
c8d2853e77f5fae31124d993e0b35176b1c8914e bdf35ed0c2adac39290be99dc3111f704270425875f4a15b21403f15c2429161 generation_config.json
c8d2853e77f5fae31124d993e0b35176b1c8914e 9deb4f9e7bebd3876f4bf238a9eb52f2f95a1fba2210a4a8239167c55c15e67d source.spm
c8d2853e77f5fae31124d993e0b35176b1c8914e 629182070d11db929990c603779345a11743b749f6586f224829303fa979c138 target.spm
c8d2853e77f5fae31124d993e0b35176b1c8914e 8209e0a7ea4e8b8da5172e4c260320ab0bfd485d5735c722a084148e6e60274f tokenizer_config.json
c8d2853e77f5fae31124d993e0b35176b1c8914e 07a5fc1c8250a0e3c503933c7e9145a9b5eee83afde59408deb640d85d79dd35 vocab.json
5611f34634b72de0608b1238a4e02845ca285f3e a76be921841367e1a5a0db52e573a119fd5c582696d3a12ad7cc35e5437c0617 model.safetensors
"
# Multilingual SBERT, the Vietnamese matching core (ADR-042, Apache-2.0), pinned the same way.
SBERT_REPO="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
SBERT_PINS="
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 6300193cb75e01cf80c96decef7187dfb33094d97cc1490b7ead6ff134476e4e config.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 b8c64b5cece00d8424b4896ea75b512b6008576088497609dfeb6bd63e6d36b8 config_sentence_transformers.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 8f4b264b80206c830bebbdcae377e137925650a433b689343a63bdc9b3145460 modules.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 70f4448f31320443fe3557cacea5abf2dcc4915dda8c80646bec9f3bb0aa5a1f sentence_bert_config.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 378eb3bf733eb16e65792d7e3fda5b8a4631387ca04d2015199c4d4f22ae554d special_tokens_map.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8 tokenizer.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 5036ea374ffedd706e3bef33e2e0d6953cb868ef8a490e76e32ba0faa37a6b9b tokenizer_config.json
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 eaa086f0ffee582aeb45b36e34cdd1fe2d6de2bef61f8a559a1bbc9bd955917b model.safetensors
e8f8c211226b894fcb81acc59f3b34ba3efd5f42 4be450dde3b0273bb9787637cfbd28fe04a7ba6ab9d36ac48e92b11e350ffc23 1_Pooling/config.json
"
# NSFW image classifier (ADR-035 D10, Apache-2.0), pinned the same way.
NSFW_REPO="Falconsai/nsfw_image_detection"
NSFW_PINS="
96cb0d0342c7afb80cab76ecc58b265fa44da256 cd8c0a19566f199b5c64da402f1d6a9daf80d094fe6536befb060a2cc59449c2 config.json
96cb0d0342c7afb80cab76ecc58b265fa44da256 a34861a24e781942424ad790b82bc99348404a2e64ea882de88c40905851698d preprocessor_config.json
96cb0d0342c7afb80cab76ecc58b265fa44da256 97b2ce64ec146884b37f98ee7944ca4891aa72f6827dc0cb10684a1cbecd5830 model.safetensors
"

die() { echo "ai-artifacts: $*" >&2; exit 1; }
lock_field() { sed -n "s/^# $1: //p" "$LOCK" | head -1; }
lock_files() { grep -v '^#' "$LOCK" | grep -c .; }

verify() {
  local dir="$1"
  [ -f "$LOCK" ] || die "no lock file $LOCK"
  [ -d "$dir" ] || return 1
  local n; n=$(find "$dir" -type f | wc -l | tr -d ' ')
  [ "$n" = "$(lock_files)" ] || { echo "ai-artifacts: $dir has $n files, lock lists $(lock_files)" >&2; return 1; }
  (cd "$dir" && grep -v '^#' "$LOCK" | sha256sum -c --strict --quiet -)
}

fetch() {
  local dest="${1:-$DEST_DEFAULT}" release bundle sum i
  release=$(lock_field release); bundle=$(lock_field bundle); sum=$(lock_field bundle-sha256)
  [ -n "$release" ] && [ -n "$bundle" ] && [ -n "$sum" ] || die "lock has no release/bundle/bundle-sha256"
  if verify "$dest" 2>/dev/null; then echo "ai-artifacts: $dest matches $release"; return 0; fi
  command -v gh >/dev/null || die "GitHub CLI (gh) not found: install it and run gh auth login"
  # Global + EXIT trap: the partial download is removed on failure too.
  mkdir -p "$WORK"; FETCH_TMP=$(mktemp -d "$WORK/fetch.XXXXXX"); trap 'rm -rf "$FETCH_TMP"' EXIT
  for i in 1 2 3; do
    gh release download "$release" --repo "$(repo)" --pattern "$bundle" --dir "$FETCH_TMP" --clobber && break
    [ "$i" != 3 ] || die "cannot download $bundle from $release"
    echo "ai-artifacts: download failed, retrying ($i/2)" >&2; sleep $((i * 5))
  done
  echo "$sum  $FETCH_TMP/$bundle" | sha256sum -c --strict --quiet - || die "$bundle does not match the lock"
  rm -rf "$dest"; mkdir -p "$dest"
  tar -xf "$FETCH_TMP/$bundle" -C "$dest"
  verify "$dest" || die "extracted files do not match the lock"
  echo "ai-artifacts: $release -> $dest"
}

repo() { git -C "$ROOT" remote get-url origin | sed -E 's#(git@github.com:|https://github.com/)##; s#\.git$##'; }

# hf_get <repo> <pins> <dir> <snapshots>: download each pinned file by commit, or copy it from
# <snapshots>/<rev>/<file>, and refuse any byte that is not the pinned sha256.
hf_get() {
  local repo="$1" pins="$2" dir="$3" snaps="$4" rev sum f out
  mkdir -p "$dir"
  while read -r rev sum f; do
    [ -n "$f" ] || continue
    out="$dir/$f"; mkdir -p "$(dirname "$out")"
    curl -fsSL --retry 5 --retry-all-errors --retry-delay 3 "https://huggingface.co/$repo/resolve/$rev/$f" -o "$out" \
      || { [ -n "$snaps" ] && cp -L "$snaps/$rev/$f" "$out" && echo "ai-artifacts: $f from $snaps"; } \
      || die "cannot get $repo $f@$rev (set the snapshots variable to a local HF cache to use it instead)"
    echo "$sum  $out" | sha256sum -c --strict --quiet - || die "$repo $f@$rev is not the pinned file"
  done <<< "$pins"
}

pack() {
  local version="$1" stage tar
  [[ "$version" =~ ^ai-artifacts-v[0-9]+$ ]] || die "version must look like ai-artifacts-v<N>"
  [ "$(lock_field release 2>/dev/null)" != "$version" ] || die "$version is already the locked release"
  stage="$WORK/staging/$version"; tar="$WORK/out/$version.tar"
  [ ! -e "$tar" ] || die "$tar exists"
  rm -rf "$stage"; mkdir -p "$stage/similarity/index" "$stage/pricing/models" "$WORK/out"

  # Working copy, explicit list only: what the services read at runtime. A file the working copy
  # lacks (a fresh worktree has no index) is carried over from the verified locked release.
  local carried=0 rel src
  for rel in similarity/index/lsh.pkl similarity/index/docs.pkl \
             pricing/models/{feature_pipeline.joblib,metadata.json,mismatch_stats.json,model_p25.json,model_p50.json,model_p75.json,model_point.json}; do
    case "$rel" in
      similarity/*) src="$SVC/app/similarity/module3_code/data/index/${rel##*/}" ;;
      *)            src="$SVC/app/pricing/models/${rel##*/}" ;;
    esac
    if [ ! -f "$src" ]; then
      [ "$carried" = 1 ] || verify "$DEST_DEFAULT" || die "$src missing and $DEST_DEFAULT does not match the lock (run fetch first)"
      carried=1; src="$DEST_DEFAULT/$rel"; echo "ai-artifacts: $rel from $(lock_field release)"
    fi
    cp "$src" "$stage/$rel"
  done
  # Hugging Face by commit. HF_SNAPSHOTS (vi->en) / SBERT_SNAPSHOTS / NSFW_SNAPSHOTS: <hf cache>/models--<org>--<name>/snapshots
  # are the fallback when the download fails. Either way the bytes must match the pinned sha256.
  hf_get "$HF_REPO" "$HF_PINS" "$stage/translator/opus-mt-vi-en" "${HF_SNAPSHOTS:-}"
  hf_get "$NSFW_REPO" "$NSFW_PINS" "$stage/moderation/nsfw" "${NSFW_SNAPSHOTS:-}"
  hf_get "$SBERT_REPO" "$SBERT_PINS" "$stage/matching/sbert-multilingual" "${SBERT_SNAPSHOTS:-}"

  # Deterministic tar: same files -> same bundle sha.
  tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -cf "$tar" -C "$stage" .
  {
    echo "# ai-service runtime artifacts — scripts/ai-artifacts.sh. Do not edit by hand."
    echo "# release: $version"
    echo "# bundle: $version.tar"
    echo "# bundle-sha256: $(sha256sum "$tar" | cut -d' ' -f1)"
    echo "# translator: $HF_REPO main@c8d2853, model.safetensors@5611f34 (refs/pr/3), sha256-pinned in this script"
    echo "# moderation: $NSFW_REPO@96cb0d0, sha256-pinned in this script"
    echo "# matching: $SBERT_REPO@e8f8c21, sha256-pinned in this script"
    (cd "$stage" && find . -type f | sed 's#^\./##' | LC_ALL=C sort | xargs sha256sum | sed 's/ [*]/  /')
  } > "$LOCK"
  echo "ai-artifacts: packed $version ($(du -h "$tar" | cut -f1)) -> $tar; lock written:"
  grep -v '^#' "$LOCK" | sed 's/^/  /'
}

publish() {
  local release bundle tar check
  release=$(lock_field release); bundle=$(lock_field bundle); tar="$WORK/out/$bundle"
  [ -f "$tar" ] || die "$tar not found: run pack first"
  echo "$(lock_field bundle-sha256)  $tar" | sha256sum -c --strict --quiet - || die "$tar does not match the lock"
  command -v gh >/dev/null || die "GitHub CLI (gh) not found: install it and run gh auth login"
  gh release create "$release" "$tar" --repo "$(repo)" --title "$release" \
    --notes "ai-service runtime artifacts. Pinned by services/ai-service/artifacts.lock; $(lock_field translator)."
  check="$WORK/publish-check"; rm -rf "$check"
  fetch "$check"; rm -rf "$check"
  echo "ai-artifacts: $release published and verified; commit services/ai-service/artifacts.lock"
}

case "${1:-}" in
  fetch)   fetch "${2:-}" ;;
  verify)  verify "${2:-$DEST_DEFAULT}" && echo "ai-artifacts: ${2:-$DEST_DEFAULT} matches $(lock_field release)" ;;
  pack)    [ -n "${2:-}" ] || die "usage: pack <version>"; pack "$2" ;;
  publish) publish ;;
  *) sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
