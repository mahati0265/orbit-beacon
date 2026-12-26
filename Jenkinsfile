pipeline {
  agent any

  options {
    timeout(time: 30, unit: 'MINUTES')                    // L2.10: Timeout
    buildDiscarder(logRotator(numToKeepStr: '10'))        // L2.10: Old build cleanup
    disableConcurrentBuilds()                             // L2.10: No parallel builds on same job
    timestamps()
  }

  triggers {
    githubPush()                                          // L2.1: GitHub webhook trigger
  }

  environment {
    REGISTRY    = 'ghcr.io/mahati0265'                    // Change if using Docker Hub (e.g. docker.io/mahati0265)
    GITHUB_USER = 'mahati0265'
    IMAGE_API      = "${REGISTRY}/orbit-beacon-api"
    IMAGE_WORKER   = "${REGISTRY}/orbit-beacon-worker"
    IMAGE_FRONTEND = "${REGISTRY}/orbit-beacon-frontend"
  }

  stages {
    stage('Checkout & Metadata') {
      steps {
        checkout scm
        script {
          env.SHORT_SHA  = sh(script: 'git rev-parse --short HEAD', returnStdout: true).trim()
          env.BUILD_TIME = sh(script: 'date -u +"%Y-%m-%dT%H:%M:%SZ"', returnStdout: true).trim()
        }
        echo "Building commit ${env.SHORT_SHA} at ${env.BUILD_TIME}"
      }
    }

    stage('Lint & Test') {                                // L2.2
      steps {
        sh '''
          node --check services/api/src/*.js
          node --check services/worker/src/*.js
          node --test services/api/test/*.js
          node --test services/worker/test/*.js
          node --test services/frontend/test/frontend.test.js
        '''
      }
    }

    stage('Secret Scan (Gitleaks)') {                     // L2.3
      steps {
        sh '''
          docker run --rm -v "$WORKSPACE:/repo" zricethezav/gitleaks:latest \
            detect --source="/repo" --no-banner --redact
        '''
      }
    }

    stage('Build Images') {                               // L2.4
      steps {
        sh """
          docker build \
            --platform linux/amd64 \
            --build-arg GIT_SHA=${env.SHORT_SHA} \
            --build-arg BUILD_TIME=${env.BUILD_TIME} \
            --build-arg GITHUB_USER=${env.GITHUB_USER} \
            -t ${IMAGE_API}:${env.SHORT_SHA} services/api

          docker build --platform linux/amd64 -t ${IMAGE_WORKER}:${env.SHORT_SHA} services/worker
          docker build --platform linux/amd64 -f services/frontend/Dockerfile -t ${IMAGE_FRONTEND}:${env.SHORT_SHA} .
        """
      }
    }

    stage('Image Scan (Trivy)') {                         // L2.5
      steps {
        sh """
          for img in ${IMAGE_API}:${env.SHORT_SHA} ${IMAGE_WORKER}:${env.SHORT_SHA} ${IMAGE_FRONTEND}:${env.SHORT_SHA}; do
            echo "Scanning \$img ..."
            docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
              aquasec/trivy:latest image \
              --exit-code 1 --severity HIGH,CRITICAL --ignore-unfixed "\$img"
          done
        """
      }
    }

    stage('Push Images to Registry') {                    // L2.6 & L2.9
      steps {
        withCredentials([usernamePassword(
          credentialsId: 'registry-creds',
          usernameVariable: 'REG_USER',
          passwordVariable: 'REG_PASS'
        )]) {
          sh """
            echo "\$REG_PASS" | docker login ${REGISTRY} -u "\$REG_USER" --password-stdin
            docker push ${IMAGE_API}:${env.SHORT_SHA}
            docker push ${IMAGE_WORKER}:${env.SHORT_SHA}
            docker push ${IMAGE_FRONTEND}:${env.SHORT_SHA}
          """
        }
      }
    }

    stage('Deploy to Cloud VM') {                         // L2.7 & L2.9
      steps {
        withCredentials([
          string(credentialsId: 'vm-host', variable: 'VM_HOST'),
          string(credentialsId: 'vm-user', variable: 'VM_USER'),
          usernamePassword(credentialsId: 'registry-creds', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')
        ]) {
          sshagent(credentials: ['vm-ssh-key']) {
            sh """
              ssh -o StrictHostKeyChecking=no \$VM_USER@\$VM_HOST '
                set -e
                echo "${REG_PASS}" | docker login ${REGISTRY} -u "${REG_USER}" --password-stdin
                cd ~/orbit-beacon
                git pull origin main
                export IMAGE_TAG=${env.SHORT_SHA}
                docker compose pull
                docker compose up -d --remove-orphans
              '
            """
          }
        }
      }
    }

    stage('Smoke Test & Auto-Rollback') {                 // L2.8
      steps {
        withCredentials([
          string(credentialsId: 'vm-host', variable: 'VM_HOST'),
          string(credentialsId: 'vm-user', variable: 'VM_USER')
        ]) {
          sshagent(credentials: ['vm-ssh-key']) {
            sh """
              set -e
              echo "Checking /health..."
              curl -sf "http://\$VM_HOST/health" | grep -q '"status":"ok"'

              echo "Checking /version matches ${env.SHORT_SHA}..."
              curl -sf "http://\$VM_HOST/version" | grep -q "${env.SHORT_SHA}"

              echo "Smoke test passed! Saving ${env.SHORT_SHA} as last known good."
              ssh -o StrictHostKeyChecking=no \$VM_USER@\$VM_HOST \
                "echo ${env.SHORT_SHA} > ~/orbit-beacon/.last_good_sha"
            """
          }
        }
      }
    }
  }

  post {
    failure {                                             // L2.8: Auto-rollback on failure
      script {
        echo "Pipeline failed! Attempting rollback to last known good SHA..."
        try {
          withCredentials([
            string(credentialsId: 'vm-host', variable: 'VM_HOST'),
            string(credentialsId: 'vm-user', variable: 'VM_USER'),
            usernamePassword(credentialsId: 'registry-creds', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASS')
          ]) {
            sshagent(credentials: ['vm-ssh-key']) {
              sh """
                ssh -o StrictHostKeyChecking=no \$VM_USER@\$VM_HOST '
                  set -e
                  echo "${REG_PASS}" | docker login ${REGISTRY} -u "${REG_USER}" --password-stdin
                  if [ -f ~/orbit-beacon/.last_good_sha ]; then
                    PREV_SHA=\$(cat ~/orbit-beacon/.last_good_sha)
                    echo "Rolling back to \$PREV_SHA..."
                    cd ~/orbit-beacon
                    export IMAGE_TAG=\$PREV_SHA
                    docker compose pull
                    docker compose up -d --remove-orphans
                  else
                    echo "No .last_good_sha found — skipping rollback."
                  fi
                '
              """
            }
          }
        } catch (e) {
          echo "Rollback skipped (credentials unavailable or rollback failed): ${e.getMessage()}"
        }
      }
    }
    always {                                              // L2.10: Cleanup step
      sh """
        docker rmi ${IMAGE_API}:${env.SHORT_SHA} ${IMAGE_WORKER}:${env.SHORT_SHA} ${IMAGE_FRONTEND}:${env.SHORT_SHA} 2>/dev/null || true
        docker image prune -f
      """
      cleanWs()
    }
  }
}
