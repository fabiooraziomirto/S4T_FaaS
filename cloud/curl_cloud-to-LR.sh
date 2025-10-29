#!/bin/bash

SHARED_SECRET="tua_chiave_super_segreta_2024"
JSON_DATA='{"name":"istruzione1-fn","githubUrl":"https://raw.githubusercontent.com/fabiooraziomirto/FaaS4Things/refs/heads/clover_LB/handler.py","runtime":"python","platform":"local","buildCommand":"pip >

TIMESTAMP=$(date +%s)
SIGNATURE="sha256=$(echo -n "${JSON_DATA}:${TIMESTAMP}" | openssl dgst -sha256 -hmac "$SHARED_SECRET" | awk '{print $2}')"

curl -X POST http://<load-balancer-ip>:5002/deploy-github \
  -H "Content-Type: application/json" \
  -H "x-signature: $SIGNATURE" \
  -H "x-signature-timestamp: $TIMESTAMP" \
  -d "$JSON_DATA"