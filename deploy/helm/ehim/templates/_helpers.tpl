{{/* Common labels */}}
{{- define "ehim.labels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{/* Fully-qualified image reference for a service entry */}}
{{- define "ehim.image" -}}
{{- $registry := .root.Values.global.imageRegistry -}}
{{- $image := .image -}}
{{- if $registry -}}{{ $registry }}/{{ $image }}{{- else -}}{{ $image }}{{- end -}}:{{ .root.Values.global.imageTag | default .root.Chart.AppVersion }}
{{- end -}}

{{/*
Merged environment for a service:
  1. ConfigMap (non-secret shared config)
  2. Secret (sensitive values)
  3. Per-service env map from values
  4. Secrets Manager bootstrap vars when configured
Rendered as envFrom + explicit env entries.
*/}}
{{- define "ehim.deployment" -}}
{{- $root := .root -}}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .Release.Name }}-{{ .name }}
  labels:
    {{- include "ehim.labels" $root | nindent 4 }}
    app.kubernetes.io/component: {{ .name }}
spec:
  replicas: {{ .replicas | default 1 }}
  selector:
    matchLabels:
      app.kubernetes.io/component: {{ .name }}
  template:
    metadata:
      labels:
        {{- include "ehim.labels" $root | nindent 8 }}
        app.kubernetes.io/component: {{ .name }}
    spec:
      serviceAccountName: {{ .Release.Name }}
      containers:
        - name: {{ .name }}
          image: {{ include "ehim.image" (dict "root" $root "image" .image) }}
          imagePullPolicy: {{ $root.Values.global.imagePullPolicy }}
          ports:
            - name: http
              containerPort: {{ .port }}
          envFrom:
            - configMapRef:
                name: {{ .Release.Name }}-config
            - secretRef:
                name: {{ .Release.Name }}-secrets
          env:
            - name: PORT
              value: {{ .port | quote }}
            {{- range $k, $v := .env }}
            - name: {{ $k }}
              value: {{ $v | quote }}
            {{- end }}
            {{- if .tlsCertPath }}
            - name: TLS_CERT_PATH
              value: {{ .tlsCertPath | quote }}
            - name: TLS_KEY_PATH
              value: {{ .tlsKeyPath | quote }}
            {{- end }}
            {{- if .tlsSecretName }}
            # Web pods: redirect plain HTTP to HTTPS and point the nginx
            # entrypoint at the mounted cert's SANs.
            - name: EHIM_HTTP_ACTION
              value: 'return 301 https://$host$request_uri;'
            - name: EHIM_TLS_SAN
              value: 'IP:13.204.190.235,DNS:ehim.careshield.com'
            {{- end }}
            {{- if $root.Values.secretsManager.arn }}
            - name: SECRETS_MANAGER_ARN
              value: {{ $root.Values.secretsManager.arn | quote }}
            - name: SECRETS_MANAGER_REGION
              value: {{ $root.Values.secretsManager.region | quote }}
            {{- end }}
          resources:
            {{- toYaml .resources | nindent 12 }}
          readinessProbe:
            httpGet:
              path: /health
              port: http
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /health
              port: http
            initialDelaySeconds: 15
            periodSeconds: 20
          {{- if .tlsSecretName }}
          volumeMounts:
            - name: tls
              mountPath: /etc/nginx/tls
              readOnly: true
          {{- end }}
          {{- with $root.Values.global.nodeSelector }}
          nodeSelector:
            {{- toYaml . | nindent 12 }}
          {{- end }}
          {{- with $root.Values.global.tolerations }}
          tolerations:
            {{- toYaml . | nindent 12 }}
          {{- end }}
      {{- if .tlsSecretName }}
      volumes:
        - name: tls
          secret:
            secretName: {{ .tlsSecretName }}
      {{- end }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ .name }}
  labels:
    {{- include "ehim.labels" $root | nindent 4 }}
    app.kubernetes.io/component: {{ .name }}
spec:
  type: ClusterIP
  selector:
    app.kubernetes.io/component: {{ .name }}
  ports:
    - name: http
      port: {{ .port }}
      targetPort: http
{{- end -}}
