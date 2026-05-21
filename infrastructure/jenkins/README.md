# Jenkins for Freelance Digital

Self-hosted Jenkins controller + Docker-enabled agent. The agent runs the
pipeline defined in [`/Jenkinsfile`](../../Jenkinsfile); every build step
that needs a language runtime (Node, Go, Python, Hardhat) is dispatched into
an ephemeral Docker container, so the agent itself only needs Docker.

## Files

| File | Purpose |
| --- | --- |
| `docker-compose.jenkins.yml` | Spins up the controller and one agent. |
| `Dockerfile.agent` | Agent image: inbound-agent + docker CLI + compose plugin. |
| `plugins.txt` | Plugins installed at controller boot. |

## Quick start

```bash
# From the repo root:
docker compose -f infrastructure/jenkins/docker-compose.jenkins.yml up -d
```

Open <http://localhost:8080> and finish the wizard. See
[`docs/jenkins-setup.md`](../../docs/jenkins-setup.md) for the full setup,
credentials, and pipeline configuration.

## Notes

- The controller is started with `user: root` only so it can read the host
  Docker socket mounted into the agent. If you bind the socket to a non-root
  group instead, set `user: jenkins` and pass the gid via the
  `--group-add` Docker option.
- The agent connects back to the controller via JNLP on port 50000. The
  `JENKINS_SECRET` env var must be supplied externally — generate it from
  *Manage Jenkins → Nodes → New Node → Permanent Agent* and inject it as a
  Docker `.env` file (do not commit it).
- On Windows + Docker Desktop, run this entire stack inside the Linux VM so
  the agent gets a real `/var/run/docker.sock`. Native Windows agents are
  intentionally not used — keeping everything in Linux containers avoids
  the PATH / line-ending issues that plague Windows pipelines.
