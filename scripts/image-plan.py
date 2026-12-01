#!/usr/bin/env python3
"""Which release images must be built? (cd-staging.yml, job "plan")

Every image is also tagged src-<hash of everything its build reads>. If that tag is in
the registry, the image for this commit is a registry-side copy (seconds, nothing built);
only the others go to the build job. Needs IMAGE_REGISTRY, IMAGE_TAG, IMAGE_PLATFORMS and
the web build arguments in the environment, and a git checkout of the commit.

  scripts/image-plan.py            plan + copy; writes `groups` to $GITHUB_OUTPUT
  scripts/image-plan.py --dry-run  print the plan, change nothing
  scripts/image-plan.py --test     self-check
"""
import hashlib
import json
import os
import posixpath
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

BAKE = ["docker", "buildx", "bake", "-f", "docker-compose.yml", "-f", "docker-compose.images.yml"]


def run(*cmd):
    return subprocess.run(cmd, check=True, stdout=subprocess.PIPE, encoding="utf-8").stdout


def parse_dockerfile(text):
    """(external base images, COPY/ADD sources taken from the build context)"""
    text = re.sub(r"^[ \t]*#.*\n", "", text.replace("\r\n", "\n"), flags=re.M)
    bases, stages, sources = [], set(), []
    for line in text.replace("\\\n", " ").splitlines():
        words = line.split()
        if not words:
            continue
        op, args = words[0].upper(), [w for w in words[1:] if not w.startswith("--")]
        if op == "FROM":
            if "$" in args[0]:
                raise ValueError(f"FROM with a variable is not supported: {line}")
            if args[0] not in stages and args[0] != "scratch":
                bases.append(args[0])
            if len(args) == 3:
                stages.add(args[2])
        elif op in ("COPY", "ADD"):
            if any(w.startswith("--from=") for w in words):
                continue
            if args[0].startswith(("[", "<<")) or any("$" in a for a in args[:-1]):
                raise ValueError(f"not supported: {line}")
            sources += args[:-1]
        elif "type=bind" in line:
            raise ValueError(f"bind mounts are not supported: {line}")
    return bases, sources


def repo_path(context, source):
    """Path to hash for a COPY source; a glob becomes its directory."""
    parts = []
    for part in posixpath.normpath(posixpath.join(context, source.lstrip("/"))).split("/"):
        if re.search(r"[*?\[]", part):
            break
        parts.append(part)
    return "/".join(parts) or "."


def tree(path):
    # "." has no ls-tree entry of its own: list its children instead.
    return run("git", "ls-tree", "HEAD", "--", *([] if path == "." else [path]))


def base_digest(image):
    # A new base image (Go or OS patch) must rebuild, exactly as `FROM tag` always did.
    for attempt in range(3):
        try:
            out = run("docker", "buildx", "imagetools", "inspect", image, "--format", "{{json .Manifest}}")
            return json.loads(out)["digest"]
        except subprocess.CalledProcessError:
            if attempt == 2:
                raise
            time.sleep(5)


def source_hash(target, platforms, digests):
    # ponytail: hashes every file under a COPY source, also ones .dockerignore drops
    # (tests); a rebuild too many, never one too few.
    context, dockerfile = target["context"], target["dockerfile"]
    with open(dockerfile, encoding="utf-8") as f:
        bases, sources = parse_dockerfile(f.read())
    copied = []
    for path in sorted({repo_path(context, s) for s in sources}):
        listing = tree(path)
        # A source git does not know (generated, mistyped) would hash as "never changes".
        if not listing:
            raise ValueError(f"{dockerfile}: COPY source {path} is not in git")
        copied.append(listing)
    inputs = {
        "platforms": platforms,
        "target": {k: v for k, v in target.items() if k not in ("tags", "context", "dockerfile", "contexts")},
        "dockerfile": tree(dockerfile),
        "ignore": [tree(dockerfile + ".dockerignore"), tree(repo_path(context, ".dockerignore"))],
        "copied": copied,
        "bases": [digests[b] for b in bases],
    }
    return hashlib.sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()[:20]


def copy_image(src, dst):
    """True if src was there and is now also dst. Any failure just means "build it"."""
    quiet = {"stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
    return not subprocess.run(["docker", "buildx", "imagetools", "create", "--tag", dst, src], **quiet).returncode


def build_group(name, members, platforms):
    """One matrix entry; members: {component: (repository, commit tag, hash)}"""
    lines = [f"*.platform={platforms}"]
    for component, (repo, tag, digest) in members.items():
        lines += [f"{component}.tags={repo}:{tag}", f"{component}.tags={repo}:src-{digest}"]
        if component == "web":
            # Multi-stage: node_modules is not in the final image, so it needs a real cache.
            lines += ["web.cache-from=type=gha,scope=web", "web.cache-to=type=gha,mode=max,scope=web"]
        elif name != "go":
            # One stage: the pushed image is its own layer cache (nothing extra to export).
            lines += [f"{component}.tags={repo}:buildcache", f"{component}.cache-to=type=inline",
                      f"{component}.cache-from=type=registry,ref={repo}:buildcache"]
        # Go: compiles live in RUN cache mounts, which no cache exporter saves. The gain is
        # one shared builder: std and common modules compile once for all the services.
    return {"name": name, "targets": ",".join(members), "set": "\n".join(lines)}


def main(dry):
    registry, tag, platforms = (os.environ[k] for k in ("IMAGE_REGISTRY", "IMAGE_TAG", "IMAGE_PLATFORMS"))
    targets = json.loads(run(*BAKE, "--print"))["target"]
    root = os.getcwd().replace("\\", "/")
    bases = {}
    for name, t in targets.items():
        if t["tags"] != [f"{registry}/fdasmart-{name}:{tag}"]:
            raise ValueError(f"{name}: unexpected image name {t['tags']}")
        # bake prints context relative to the repo (or absolute), dockerfile relative to context.
        context = t.get("context", ".").replace("\\", "/")
        t["context"] = posixpath.relpath(context, root) if posixpath.isabs(context) or ":" in context else context
        t["dockerfile"] = posixpath.normpath(posixpath.join(t["context"], t.get("dockerfile", "Dockerfile").replace("\\", "/")))
        with open(t["dockerfile"], encoding="utf-8") as f:
            bases[name] = parse_dockerfile(f.read())[0]

    with ThreadPoolExecutor(6) as pool:
        images = sorted({b for group in bases.values() for b in group})
        digests = dict(zip(images, pool.map(base_digest, images)))

        def plan(name):
            repo = f"{registry}/fdasmart-{name}"
            digest = source_hash(targets[name], platforms, digests)
            return name, repo, digest, not dry and copy_image(f"{repo}:src-{digest}", f"{repo}:{tag}")

        rows = list(pool.map(plan, sorted(targets)))
    groups, report = {}, ["| Image | Source hash | Action |", "|---|---|---|"]
    for name, repo, digest, reused in rows:
        group = "go" if any(b.startswith("golang:") for b in bases[name]) else name
        report.append(f"| {name} | `{digest}` | {'reused' if reused else '**build** (' + group + ')'} |")
        if not reused:
            groups.setdefault(group, {})[name] = (repo, tag, digest)
    out = json.dumps([build_group(g, m, platforms) for g, m in groups.items()])
    print("\n".join(report), out, sep="\n")
    for var, text in (("GITHUB_STEP_SUMMARY", "\n".join(report)), ("GITHUB_OUTPUT", f"groups={out}")):
        if os.environ.get(var):
            with open(os.environ[var], "a", encoding="utf-8") as f:
                f.write(text + "\n")


def self_check():
    bases, sources = parse_dockerfile(
        "# syntax=docker/dockerfile:1.7\nFROM --platform=$BUILDPLATFORM golang:1.26-alpine AS builder\n"
        "# COPY not/this /x\nCOPY go.mod go.sum* ./\nRUN --mount=type=cache,target=/x a \\\n    COPY b\n"
        "COPY --chown=1:1 src/ ./\nFROM builder AS t\nFROM alpine:3.20\nCOPY --from=builder /out /app\n")
    assert bases == ["golang:1.26-alpine", "alpine:3.20"], bases
    assert sources == ["go.mod", "go.sum*", "src/"], sources
    assert repo_path(".", "packages/go-auth/") == "packages/go-auth"
    assert repo_path("services/x", "go.sum*") == "services/x"
    assert repo_path("services/x", ".") == "services/x"
    assert repo_path(".", "*.json") == "." and repo_path(".", ".") == "."
    for bad in ("FROM $X\n", 'COPY ["a", "b"]\n', "COPY $A b\n", "RUN --mount=type=bind,target=/x y\n"):
        try:
            parse_dockerfile(bad)
        except ValueError:
            continue
        raise AssertionError(bad)
    members = {"a": ("r/a", "s", "h"), "b": ("r/b", "s", "h")}
    go = build_group("go", members, "linux/arm64")
    assert go["targets"] == "a,b" and "b.tags=r/b:src-h" in go["set"] and "cache" not in go["set"]
    assert "type=inline" in build_group("ai-service", {"ai-service": members["a"]}, "p")["set"]
    print("ok")


if __name__ == "__main__":
    self_check() if "--test" in sys.argv else main("--dry-run" in sys.argv)
