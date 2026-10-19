// Freelance Digital — Jenkins CI/CD pipeline.
//
// Design notes:
// - Every language toolchain (Node, Go, Python, Hardhat) is invoked inside an
//   ephemeral Docker container so the Jenkins agent only needs Docker installed.
//   This avoids the PATH / version-mismatch issues that plague Windows agents.
// - Build/test stages run on every branch. Deploy stages are gated on branch
//   (`dev/staging` -> staging, `main` -> production with manual approval).
// - Health check is mandatory after every deploy; a failed health check fails
//   the build and triggers automatic log collection in the `post.failure` block.
// - Cleanup only prunes dangling images / ephemeral CI containers; the running
//   `freelance-staging` / `freelance-prod` compose projects are intentionally
//   left alone.

pipeline {
  agent any

  parameters {
    choice(
      name: 'DEPLOY_ENV',
      choices: ['auto', 'none', 'staging', 'production'],
      description: '"auto" deploys based on branch (main -> production, dev/staging -> staging). "none" skips deploy entirely.'
    )
    booleanParam(name: 'SKIP_TESTS', defaultValue: false, description: 'Skip lint/test stages (emergency rebuild only).')
    booleanParam(name: 'PUSH_IMAGES', defaultValue: false, description: 'Push images to the registry even on a feature branch.')
    booleanParam(name: 'FORCE_REBUILD', defaultValue: false, description: 'Pass --no-cache to docker compose build.')
  }

  options {
    timestamps()
    ansiColor('xterm')
    timeout(time: 60, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
    disableConcurrentBuilds()
  }

  environment {
    REGISTRY              = 'ghcr.io/tuanzeebee/freelance-digital'
    IMAGE_TAG             = "${env.GIT_COMMIT ? env.GIT_COMMIT.take(8) : 'dev'}"
    COMPOSE_PROJECT_NAME  = "freelance-ci-${env.BUILD_NUMBER}"
    DOCKER_BUILDKIT       = '1'
    COMPOSE_DOCKER_CLI_BUILD = '1'
    // docker-compose.yml puts optional services behind profiles; CI and
    // deploys always want the whole stack.
    COMPOSE_PROFILES      = 'full'
    // Node / Go / Python pinned to the same versions used in GitHub Actions.
    NODE_IMAGE            = 'node:20-alpine'
    GO_IMAGE              = 'golang:1.26-alpine'
    PY_IMAGE              = 'python:3.12-slim'
  }

  stages {

    stage('Info') {
      steps {
        sh '''
          set -eu
          echo "Branch:       ${BRANCH_NAME:-${GIT_BRANCH:-unknown}}"
          echo "Commit:       ${GIT_COMMIT:-unknown}"
          echo "Build number: ${BUILD_NUMBER}"
          echo "Image tag:    ${IMAGE_TAG}"
          echo "Registry:     ${REGISTRY}"
          echo "----"
          docker version
          docker compose version
        '''
      }
    }

    stage('Lint & Test') {
      when { not { expression { return params.SKIP_TESTS } } }
      parallel {

        stage('Web (Next.js)') {
          steps {
            sh '''
              set -eu
              docker run --rm \
                -v "$WORKSPACE":/repo -w /repo \
                ${NODE_IMAGE} sh -c "
                  set -e
                  npm install --no-audit --no-fund
                  npm run lint --workspace=@freelance-digital/web
                  npm run typecheck --workspace=@freelance-digital/web
                "
            '''
          }
        }

        stage('Go services') {
          matrix {
            axes {
              axis {
                name 'SERVICE'
                values 'api-gateway', 'user-service', 'asset-service', 'blockchain-service', 'notification-service'
              }
            }
            stages {
              stage('Build & vet') {
                steps {
                  sh '''
                    set -eu
                    docker run --rm --pull=always \
                      -v "$WORKSPACE/services/${SERVICE}":/src \
                      -w /src ${GO_IMAGE} sh -c "
                        set -e
                        go mod tidy
                        go vet ./...
                        go build ./...
                      "
                  '''
                }
              }
            }
          }
        }

        stage('AI service (Python)') {
          steps {
            sh '''
              set -eu
              docker run --rm \
                -v "$WORKSPACE/services/ai-service":/app -w /app \
                ${PY_IMAGE} sh -c "
                  set -e
                  pip install --quiet --no-cache-dir -r requirements.txt
                  python -c 'import main; print(\"import ok\")'
                "
            '''
          }
        }

        stage('Contracts (Hardhat)') {
          steps {
            sh '''
              set -eu
              docker run --rm \
                -v "$WORKSPACE":/repo -w /repo/contracts \
                ${NODE_IMAGE} sh -c "
                  set -e
                  npm install --no-audit --no-fund
                  npx hardhat compile
                  npx hardhat test
                "
            '''
          }
        }

      } // parallel
    }

    stage('Build images') {
      steps {
        sh '''
          set -eu
          CACHE_FLAG=""
          if [ "${FORCE_REBUILD}" = "true" ]; then
            CACHE_FLAG="--no-cache"
          fi
          docker compose -f docker-compose.yml build ${CACHE_FLAG}
        '''
      }
    }

    stage('Tag images') {
      steps {
        sh '''
          set -eu
          for SVC in web api-gateway user-service asset-service blockchain-service ai-service notification-service; do
            SRC="${COMPOSE_PROJECT_NAME}-${SVC}"
            # docker compose may also tag images as "<project>_<service>:latest"
            if ! docker image inspect "${SRC}:latest" >/dev/null 2>&1; then
              SRC="${COMPOSE_PROJECT_NAME}_${SVC}"
            fi
            if docker image inspect "${SRC}:latest" >/dev/null 2>&1; then
              docker tag "${SRC}:latest" "${REGISTRY}/${SVC}:${IMAGE_TAG}"
              docker tag "${SRC}:latest" "${REGISTRY}/${SVC}:${BRANCH_NAME:-dev}"
              echo "Tagged ${REGISTRY}/${SVC}:${IMAGE_TAG}"
            else
              echo "WARN: image for ${SVC} not found under project ${COMPOSE_PROJECT_NAME}; skipping tag"
            fi
          done
        '''
      }
    }

    stage('Push images') {
      when {
        anyOf {
          expression { return params.PUSH_IMAGES }
          branch 'main'
          branch 'dev/staging'
        }
      }
      steps {
        withCredentials([usernamePassword(
          credentialsId: 'docker-registry',
          usernameVariable: 'REG_USER',
          passwordVariable: 'REG_PASS'
        )]) {
          sh '''
            set -eu
            echo "${REG_PASS}" | docker login "${REGISTRY%%/*}" -u "${REG_USER}" --password-stdin
            for SVC in web api-gateway user-service asset-service blockchain-service ai-service notification-service; do
              if docker image inspect "${REGISTRY}/${SVC}:${IMAGE_TAG}" >/dev/null 2>&1; then
                docker push "${REGISTRY}/${SVC}:${IMAGE_TAG}"
                docker push "${REGISTRY}/${SVC}:${BRANCH_NAME:-dev}"
              fi
            done
            docker logout "${REGISTRY%%/*}" || true
          '''
        }
      }
    }

    stage('Deploy staging') {
      when {
        anyOf {
          expression { return params.DEPLOY_ENV == 'staging' }
          allOf {
            branch 'dev/staging'
            expression { return params.DEPLOY_ENV == 'auto' }
          }
        }
      }
      steps {
        withCredentials([file(credentialsId: 'staging-env', variable: 'ENV_FILE')]) {
          sh '''
            set -eu
            cp "${ENV_FILE}" .env.staging
            docker compose -p freelance-staging --env-file .env.staging up -d --build --remove-orphans
            rm -f .env.staging
          '''
        }
      }
    }

    stage('Approve production deploy') {
      when {
        anyOf {
          expression { return params.DEPLOY_ENV == 'production' }
          allOf {
            branch 'main'
            expression { return params.DEPLOY_ENV == 'auto' }
          }
        }
      }
      steps {
        timeout(time: 30, unit: 'MINUTES') {
          input(
            message: "Deploy commit ${env.GIT_COMMIT?.take(8)} to PRODUCTION?",
            ok: 'Deploy',
            submitterParameter: 'APPROVER'
          )
        }
      }
    }

    stage('Deploy production') {
      when {
        anyOf {
          expression { return params.DEPLOY_ENV == 'production' }
          allOf {
            branch 'main'
            expression { return params.DEPLOY_ENV == 'auto' }
          }
        }
      }
      steps {
        withCredentials([file(credentialsId: 'production-env', variable: 'ENV_FILE')]) {
          sh '''
            set -eu
            cp "${ENV_FILE}" .env.production
            docker compose -p freelance-prod --env-file .env.production up -d --build --remove-orphans
            rm -f .env.production
          '''
        }
      }
    }

    stage('Health check') {
      when {
        anyOf {
          expression { return params.DEPLOY_ENV == 'staging' }
          expression { return params.DEPLOY_ENV == 'production' }
          allOf {
            expression { return params.DEPLOY_ENV == 'auto' }
            anyOf {
              branch 'main'
              branch 'dev/staging'
            }
          }
        }
      }
      steps {
        script {
          def deployedToProd = (params.DEPLOY_ENV == 'production') ||
                               (params.DEPLOY_ENV == 'auto' && env.BRANCH_NAME == 'main')
          def project = deployedToProd ? 'freelance-prod' : 'freelance-staging'
          sh "COMPOSE_PROJECT=${project} make health"
        }
      }
    }

  } // stages

  post {
    always {
      sh '''
        echo "----- docker compose ps (CI project) -----"
        docker compose -p "${COMPOSE_PROJECT_NAME}" ps || true
        echo "----- disk usage -----"
        docker system df || true
      '''
    }
    failure {
      sh '''
        mkdir -p logs
        for project in "${COMPOSE_PROJECT_NAME}" freelance-staging freelance-prod; do
          docker compose -p "$project" logs --no-color --tail=500 > "logs/${project}.log" 2>&1 || true
        done
      '''
      archiveArtifacts artifacts: 'logs/**/*.log', allowEmptyArchive: true, fingerprint: true
    }
    cleanup {
      sh '''
        # Tear down ONLY the ephemeral CI compose project. Never touch staging/prod.
        docker compose -p "${COMPOSE_PROJECT_NAME}" down -v --remove-orphans || true
        docker image prune -f || true
        # Remove the locally-tagged build images so we don't leak disk space.
        for SVC in web api-gateway user-service asset-service blockchain-service ai-service notification-service; do
          docker image rm "${REGISTRY}/${SVC}:${IMAGE_TAG}" 2>/dev/null || true
        done
      '''
    }
  }
}
