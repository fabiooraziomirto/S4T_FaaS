curl -X POST http://localhost:<nuctl-function-port> \
  -H "Content-Type: application/json" \
  -d '{"variable": "server1", "function": "getData"}'