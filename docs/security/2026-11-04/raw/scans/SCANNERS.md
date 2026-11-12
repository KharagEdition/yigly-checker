# Scanner summaries (2026-11-04) — values redacted, leads only

## gitleaks 8.30.1 (history, 248 commits; and working tree)
```
[history]
generic-api-key | backend/tests/unit/customer-errors.test.ts:49 | commit b5d3ee74
generic-api-key | backend/src/config/swagger.ts:461 | commit 5b2e845e
generic-api-key | Android/YiglyChecker/backend/src/config/swagger.ts:205 | commit 55ef7c88
generic-api-key | Android/YiglyChecker/backend/src/config/swagger.ts:206 | commit 55ef7c88
generic-api-key | Android/YiglyChecker/backend/src/config/swagger.ts:267 | commit 55ef7c88
generic-api-key | Android/YiglyChecker/backend/src/config/swagger.ts:268 | commit 55ef7c88
generic-api-key | Android/YiglyChecker/backend/src/config/swagger.ts:325 | commit 55ef7c88
gcp-api-key | Android/YiglyChecker/app/google-services.json:31 | commit b4dd07d2
[tree]
gcp-api-key | Android/YiglyChecker/app/google-services.json:39 | commit 
generic-api-key | backend/tests/unit/customer-errors.test.ts:49 | commit 
generic-api-key | backend/src/config/swagger.ts:427 | commit 
generic-api-key | backend/src/config/swagger.ts:428 | commit 
generic-api-key | backend/src/config/swagger.ts:489 | commit 
generic-api-key | backend/src/config/swagger.ts:490 | commit 
generic-api-key | backend/src/config/swagger.ts:543 | commit 
```

## npm audit --omit=dev
### backend
```
{
  "info": 0,
  "low": 0,
  "moderate": 24,
  "high": 8,
  "critical": 0,
  "total": 32
}
high	@langchain/core	<=1.1.28 || 1.1.50-dev-1781580357424 - 1.2.0-dev-1775763803878
high	@langchain/openai	<=1.0.0-alpha.3 || 1.2.0-dev-1765431816670 - 1.2.0-dev-1765433794876 || 1.2.8-dev-1771365493298
high	body-parser	<1.20.9
high	follow-redirects	1.16.0 - 1.16.1
high	langchain	0.0.8 - 1.2.27 || >=2.0.0-dev-1765937705265
high	langsmith	<=0.5.26
high	openai	4.55.0 - 5.23.2
high	zod	<4.6.6
moderate	@google-cloud/firestore	7.5.0-pre.0 || 7.6.0 - 7.11.6
moderate	@google-cloud/storage	2.2.0 - 2.5.0 || 5.19.0 - 8.0.0
moderate	@langchain/anthropic	0.0.3 - 0.3.34 || 1.2.0 - 1.3.16 || >=2.0.0-dev-1765937705265
moderate	@langchain/google-genai	<=0.2.18 || 1.0.3 - 2.1.16 || >=3.0.0-dev-1765937705265
moderate	@langchain/textsplitters	<=0.1.0
moderate	@newrelic/security-agent	<=3.0.3
moderate	@opentelemetry/core	<2.8.0
moderate	@opentelemetry/exporter-metrics-otlp-http	<=0.218.0
moderate	@opentelemetry/exporter-metrics-otlp-proto	<=0.218.0
moderate	@opentelemetry/otlp-exporter-base	<=0.218.0
moderate	@opentelemetry/otlp-transformer	<=0.218.0
moderate	@opentelemetry/resources	0.8.0 - 2.7.1
moderate	@opentelemetry/sdk-logs	<=0.218.0
moderate	@opentelemetry/sdk-metrics	<=2.7.1
moderate	@opentelemetry/sdk-trace-base	<=2.7.1
moderate	fast-xml-parser	<5.7.0
moderate	firebase-admin	7.0.0 - 8.2.0 || 11.0.0 - 14.3.0
moderate	gaxios	6.4.0 - 6.7.1
moderate	google-gax	4.0.5-experimental - 4.6.1
moderate	newrelic	10.3.0 - 14.0.0
moderate	qs	2.2.5 - 6.16.0
moderate	retry-request	7.0.0 - 7.0.2
moderate	teeny-request	3.9.1 - 9.0.0
moderate	uuid	<11.1.1
```
### Web-landing
```
{
  "info": 0,
  "low": 0,
  "moderate": 27,
  "high": 5,
  "critical": 0,
  "total": 32
}
high	@firebase/firestore	1.3.1-0 - 1.3.1-canary.df1b588 || 1.3.2-0 - 1.3.3-canary.bc4a844 || 1.13.1-0 - 1.13.1-canary.ce3addba || 1.14.0-0 - 1.15.1 || 3.7.3-20221108184443 - 3.7.3-canary.fde5adf63 || >=3.8.0-20221206221533
high	@firebase/firestore-compat	<=0.0.900-exp.520ca39d0 || 0.2.3-20221108184443 - 0.2.3-canary.fde5adf63 || >=0.3.0-20221206221533
high	@grpc/grpc-js	<=1.13.5
high	firebase	0.900.22 || 6.0.2-0 - 6.0.2-canary.42eae23 || 6.0.3-0 - 6.0.4-canary.bc4a844 || 7.9.1-0 - 7.9.1-canary.0396117e || 7.13.2-0 - 7.13.2-canary.ce3addba || 7.14.0-0 - 7.15.1 || 8.10.0-20217172214 - 8.10.0-canary.f40c0db53 || 9.0.0-20217250818 - 9.0.0-canary.d0d3acb10 || 9.0.1-2021727231341 - 9.0.1-canary.e039e1472 || 9.0.2-2021891633 - 9.0.2-canary.ff9baf70c || 9.0.3-202181503543 - 9.1.0-canary.f7d8324a1 || 9.1.1-2021830195733 - 9.1.1-canary.e70de6201 || 9.1.2-20219523556 - 9.1.2-canary.fc1d36497 || 9.13.1-20221108184443 - 9.14.0-canary.fde5adf63 || >=9.15.0-20221206221533
high	postcss	<=8.5.22
moderate	@tiptap/core	<=3.30.3
moderate	@tiptap/extension-blockquote	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-bold	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-bubble-menu	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-bullet-list	<=2.27.3
moderate	@tiptap/extension-code	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-code-block	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-document	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-dropcursor	<=2.27.3
moderate	@tiptap/extension-floating-menu	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-gapcursor	<=2.27.3
moderate	@tiptap/extension-hard-break	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-heading	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-history	<=2.27.3
moderate	@tiptap/extension-horizontal-rule	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-italic	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-list-item	<=2.27.3
moderate	@tiptap/extension-ordered-list	<=2.27.3
moderate	@tiptap/extension-paragraph	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-placeholder	<=2.27.3
moderate	@tiptap/extension-strike	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-text	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-text-align	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/extension-text-style	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/react	<=3.0.0-next.8 || 3.22.4 - 3.30.3
moderate	@tiptap/starter-kit	<=3.0.0-next.8 || 3.30.0 - 3.30.3
moderate	next	9.3.4-canary.0 - 16.3.0-preview.10
```
### Desktop
```
{
  "info": 0,
  "low": 0,
  "moderate": 0,
  "high": 0,
  "critical": 0,
  "total": 0
}
```

## cargo audit 0.22.2 (Desktop/src-tauri)
```
vulnerabilities: 0
unmaintained: proc-macro-error@1.0.4, zbus_names@4.3.5, zvariant@5.15.1, zvariant_derive@5.15.1
unsound: glib@0.18.5
```

## Not run
- semgrep, osv-scanner, trufflehog: not installed on this Windows machine.
- Android ./gradlew lint: needs SDK and dependency downloads.
