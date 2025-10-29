# IoT Load Balancer System for Nuclio Deployment

Distributed load balancing system for deploying Nuclio functions on IoT edge workers, with HMAC-SHA256 authentication.

**Request Flow:**
1. **Cloud** → sends request to Load Balancer
2. **Load Balancer** → selects available node and signs the request
3. **Forward Server** → verifies signature and forwards to Deploy Server
4. **IoT Deploy Server** → verifies signature and executes Nuclio deployment

## 🔐 Security

All communications are protected with **HMAC-SHA256**:
- Each request is signed with a shared secret
- Signature includes request body and timestamp
- Requests with missing or invalid signature are rejected
- Protection against replay attacks (5-minute timeout)

## 🚀 Quick Setup

### 1. Prerequisites

```bash
# Python 3.x with Flask for Load Balancer
pip install flask requests

# Node.js (v14+) for LR and Edge
node --version

# Nuclio CLI for LR
nuctl version
```

### 2. Secret Configuration

**Set the same secret on all servers:**

```bash
export SHARED_SECRET='your_super_secret_key_2024'
```

⚠️ **IMPORTANT**: Change the default secret in production!

### 3. Start Servers

**Terminal 1 - Load Balancer (port 5002):**
```bash
export SHARED_SECRET='your_super_secret_key_2024'
python3 loadbalancer.py
```

**Terminal 2 - LR Server (port 8888):**
```bash
export SHARED_SECRET='your_super_secret_key_2024'
node lr-server.js
```

**Terminal 3 - Forward Server (port 3000):**
```bash
export SHARED_SECRET='your_super_secret_key_2024'
node edge-server.js
```

**Terminal 4 - Mock Server (port 8080) - Optional for testing:**
```bash
export SHARED_SECRET='your_super_secret_key_2024'
node mock.js
```

## 📡 API Endpoints

### Load Balancer

**Base URL:** `http://<load-balancer-ip>:5002`

#### POST `/deploy`
Inline deployment of a Nuclio function

**Body:**
```json
{
  "name": "my-function",
  "code": "package main\n\nimport ...",
  "runtime": "golang",
  "buildCommand": "go mod download"
}
```

#### POST `/deploy-github`
Deploy from GitHub repository

**Body:**
```json
{
  "name": "my-function",
  "githubUrl": "https://github.com/user/repo",
  "runtime": "python",
  "platform": "local",
  "buildCommand": "pip install requests",
  "handler": "handler:handler",
  "subPath": "functions/my-func",
  "env": [
    {"name": "VAR_NAME", "value": "var_value"}
  ]
}
```

#### GET `/status`
Load balancer status

**Response:**
```json
{
  "status": "running",
  "nodes": ["http://10.42.0.164:50012"],
  "supported_endpoints": ["/deploy", "/deploy-github", "/status"]
}
```

### LR Server

**Base URL:** `http://<LR-ip>:8888`

#### GET `/health`
Server health check

#### POST `/deploy`
Deploy inline function

#### POST `/deploy-github`
Deploy from GitHub

## 🔧 Usage

### Option 1: Bash Script (Recommended)

The `deploy.sh` script comes ready-to-use with:
- ✅ Error handling and validation
- ✅ Colored and formatted output
- ✅ Configuration via environment variables
- ✅ HTTP status code handling
- ✅ Automatic JSON formatting

**Basic usage:**
```bash
chmod +x deploy.sh
./deploy.sh
```

**With custom configuration:**
```bash
# Option 1: Export variables
export SHARED_SECRET='your_super_secret_key_2024'
export LB_URL='http://192.168.1.246:5002'
./deploy.sh

# Option 2: Inline
SHARED_SECRET='my_secret' LB_URL='http://10.0.0.1:5002' ./deploy.sh
```

**Example output:**
```
[INFO] Preparing deployment...
[INFO] Target: http://192.168.1.246:5002/deploy-github
[INFO] Function: istruzione1-fn
[INFO] Timestamp: 1730208945
[INFO] Signature: sha256=a1b2c3d4e5f6...
[INFO] Sending request...

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[INFO] ✓ Deployment completed successfully!

{
  "status": "success",
  "node": "http://10.42.0.164:50012",
  "response": {...}
}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
```

**Prerequisites:**
```bash
# OpenSSL (already installed on most systems)
openssl version

# jq for JSON formatting (optional but recommended)
sudo apt-get install jq  # Debian/Ubuntu
brew install jq          # macOS
```

### Option 2: Python Script

Create `deploy.py`:

```python
#!/usr/bin/env python3
import requests
import hmac
import hashlib
import time
import json
import os

LOAD_BALANCER_URL = os.getenv('LB_URL', 'http://192.168.1.246:5002')
SHARED_SECRET = os.getenv('SHARED_SECRET', 'changeme')

def compute_signature(secret, body_bytes, timestamp):
    msg = body_bytes + b':' + str(timestamp).encode()
    mac = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
    return f"sha256={mac}"

def deploy_github(data):
    endpoint = f"{LOAD_BALANCER_URL}/deploy-github"
    body = json.dumps(data).encode('utf-8')
    timestamp = int(time.time())
    signature = compute_signature(SHARED_SECRET, body, timestamp)
    
    headers = {
        'Content-Type': 'application/json',
        'x-signature': signature,
        'x-signature-timestamp': str(timestamp)
    }
    
    print(f"📤 Sending request to {endpoint}")
    response = requests.post(endpoint, data=body, headers=headers, timeout=180)
    
    print(f"📥 Response: {response.status_code}")
    print(json.dumps(response.json(), indent=2))
    
    return response

if __name__ == '__main__':
    deploy_data = {
        "name": "istruzione1-fn",
        "githubUrl": "https://github.com/user/repo",
        "runtime": "python",
        "platform": "local",
        "buildCommand": "pip install requests",
        "handler": "handler:handler",
        "env": [
            {"name": "INSTRUCTION_TYPE", "value": "istruzione1"},
            {"name": "SHARED_SECRET", "value": SHARED_SECRET},
            {"name": "FORWARD_URL", "value": "http://10.42.1.70:3000/forward"}
        ]
    }
    
    deploy_github(deploy_data)
```

Usage:
```bash
chmod +x deploy.py
export SHARED_SECRET='your_super_secret_key_2024'
export LB_URL='http://192.168.1.246:5002'
python3 deploy.py
```

### Forward Server
This request will be done inside LR since it is the function deployed using Nuctl that forward the command

**Base URL:** `http://<forward-server-ip>:3000`

#### POST `/forward`
Forward request to target server

**Body:**
```json
{
  "variable": "server1",
  "function": "my-function",
  "data": {...}
}
```

**Example:**
```bash
curl -X POST http://localhost:32770 \
  -H "Content-Type: application/json" \
  -d '{"variable": "server1", "function": "getData"}'
```

## 📊 Logs and Monitoring

All servers have detailed logging:

**Load Balancer:**
```
2025-10-29 10:30:15 - INFO - ===== NEW REQUEST /deploy-github =====
2025-10-29 10:30:15 - INFO - Client IP: 192.168.1.100
2025-10-29 10:30:15 - INFO - Body received: 458 bytes
2025-10-29 10:30:15 - INFO - Available node found: http://10.42.0.164:50012
2025-10-29 10:30:15 - INFO - Forwarding request to http://10.42.0.164:50012/deploy-github
2025-10-29 10:30:18 - INFO - Response from http://10.42.0.164:50012: status=200
```

**Forward Server:**
```
[2025-10-29T10:30:15.123Z] POST /forward from 192.168.1.246
[AUTH] Signature verification: OK ✓
[FORWARD] → http://localhost:8888
[FORWARD] Response: 200
```

**LR Server:**
```
[2025-10-29T10:30:15.456Z] POST /deploy-github from 127.0.0.1
[AUTH] Signature verification: OK ✓
[DEPLOY-GITHUB] GitHub deploy request received: istruzione1-fn
[DEPLOY-GITHUB] Executing: nuctl deploy istruzione1-fn --path "https://github.com/user/repo" ...
[DEPLOY-GITHUB] Success: istruzione1-fn
```

## 🔍 Troubleshooting

### Error: "Invalid signature"

**Common causes:**
1. Different secret between servers
2. Incorrect header case (use `x-signature`, not `X-Signature`)
3. Expired timestamp (>5 minutes)
4. Body modified after signing

**Solution:**
```bash
# Verify all servers use the same secret
echo $SHARED_SECRET

# Restart all servers with the same secret
export SHARED_SECRET='same_secret_for_all'
```

### Error: "No nodes available"

**Cause:** Forward Server not responding to health check

**Solution:**
```bash
# Verify Forward Server is listening
curl http://10.42.0.164:50012/health

# Check Load Balancer logs
# Verify IP address in NODES[]
```

### Error: "Connection refused"

**Cause:** Server not started or firewall blocking

**Solution:**
```bash
# Verify server is listening
netstat -tuln | grep <port>

# For Load Balancer:
netstat -tuln | grep 5002

# Check firewall (Ubuntu/Debian)
sudo ufw status
sudo ufw allow 5002/tcp
```

### Slow deployment or timeout

**Cause:** Complex build or slow network

**Solution:**
```python
# Increase timeout in Load Balancer
response = forward_request(node_url, "/deploy-github", raw, timeout=300)  # 5 minutes
```

### Error: "openssl not found" in deploy.sh script

**Cause:** OpenSSL not installed

**Solution:**
```bash
# Ubuntu/Debian
sudo apt-get update && sudo apt-get install openssl

# macOS
brew install openssl

# Verify installation
openssl version
```

### deploy.sh script has no execution permissions

**Cause:** File not executable

**Solution:**
```bash
chmod +x deploy.sh
./deploy.sh
```

## 🏗️ Advanced Configuration

### Multiple Nodes

In `loadbalancer.py`:

```python
NODES = [
    "http://10.42.0.164:50012",  # Node 1
    "http://10.42.0.165:50012",  # Node 2
    "http://10.42.0.166:50012",  # Node 3
]
```

### Multiple Target Servers

In `forward.js`:

```javascript
const TARGET_SERVERS = {
  server1: 'http://localhost:8888',
  server2: 'http://192.168.1.100:8888',
  production: 'https://prod-server.example.com:8888',
};
```

### Environment Variables

All configurations can be overridden via environment variables:

```bash
# Load Balancer
export SHARED_SECRET='secret123'
export FLASK_ENV='production'

# Forward Server
export SHARED_SECRET='secret123'
export PORT='3000'

# IoT Deploy Server
export SHARED_SECRET='secret123'
export PORT='8888'
export NUCTL_PATH='/usr/local/bin/nuctl'
export TEMP_DIR='/var/tmp/nuclio-functions'
```

## 🧪 Testing

### Test Health Checks

```bash
# Load Balancer
curl http://localhost:5002/status

# Forward Server (through Load Balancer)
curl http://10.42.0.164:50012/health

# IoT Deploy Server
curl http://127.0.0.1:8888/health

# Mock Server
curl http://localhost:8080
```

### Test Complete Deployment

```bash
# 1. Start all servers
# 2. Execute test deployment
./deploy.sh

# 3. Verify deployed function
nuctl get functions

# 4. Test the function
nuctl invoke istruzione1-fn
```

## 📚 References

- [Nuclio Documentation](https://nuclio.io/docs/)
- [Flask Documentation](https://flask.palletsprojects.com/)
- [Node.js HMAC](https://nodejs.org/api/crypto.html#crypto_class_hmac)

---

**Version:** 1.0.0  
**Last Updated:** October 2025