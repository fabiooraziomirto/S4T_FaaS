const http = require('http');
const crypto = require('crypto');

const MOCK_PORT = 8080;
const SECRET = process.env.SHARED_SECRET || 'changeme';
const SIGNATURE_HEADER = 'x-signature';
const TIMESTAMP_HEADER = 'x-signature-timestamp';
const TIMESTAMP_TOLERANCE = 300;

function computeSignature(secret, bodyBuffer, timestamp) {
  const msg = Buffer.concat([bodyBuffer, Buffer.from(':' + timestamp)]);
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(msg);
  return 'sha256=' + hmac.digest('hex');
}

function safeCompare(a, b) {
  try {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

function verifySignature(req, rawBuffer) {
  const sig = req.headers[SIGNATURE_HEADER];
  const ts = parseInt(req.headers[TIMESTAMP_HEADER], 10);
  
  if (!sig) {
    console.warn('[MOCK][AUTH] Nessuna firma → modalità legacy');
    return true;
  }
  
  const now = Math.floor(Date.now() / 1000);
  if (!ts || Math.abs(now - ts) > TIMESTAMP_TOLERANCE) {
    console.warn('[MOCK][AUTH] Timestamp non valido o scaduto');
    console.warn(`  Timestamp richiesta: ${ts}, Timestamp attuale: ${now}, Differenza: ${Math.abs(now - ts)}s`);
    return false;
  }
  
  const expected = computeSignature(SECRET, rawBuffer, ts);
  const isValid = safeCompare(expected, sig);
  
  console.log(`[MOCK][AUTH] Verifica firma: ${isValid ? 'OK ✓' : 'FALLITA ✗'}`);
  if (!isValid) {
    console.log(`  Firma ricevuta:  ${sig}`);
    console.log(`  Firma attesa:    ${expected}`);
  }
  
  return isValid;
}

const server = http.createServer((req, res) => {
  console.log(`\n[${new Date().toISOString()}] ${req.method} ${req.url}`);
  console.log(`[MOCK] IP client: ${req.connection.remoteAddress}`);
  
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Signature, X-Signature-Timestamp');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  if (req.method === 'POST') {
    let buffers = [];
    req.on('data', (chunk) => buffers.push(chunk));
    req.on('end', () => {
      const rawBuffer = Buffer.concat(buffers);
      
      console.log(`[MOCK] Body ricevuto: ${rawBuffer.length} bytes`);
      console.log(`[MOCK] Headers ricevuti:`, {
        'content-type': req.headers['content-type'],
        [SIGNATURE_HEADER]: req.headers[SIGNATURE_HEADER] ? '***' : 'assente',
        [TIMESTAMP_HEADER]: req.headers[TIMESTAMP_HEADER]
      });
      
      if (!verifySignature(req, rawBuffer)) {
        console.error('[MOCK] ✗ AUTENTICAZIONE FALLITA - Firma non valida');
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Firma non valida' }));
        return;
      }
      
      try {
        const body = JSON.parse(rawBuffer.toString());
        console.log('[MOCK] ✓ Richiesta autenticata e parsata con successo');
        console.log('[MOCK] Payload ricevuto:', JSON.stringify(body, null, 2));
        
        // Simula un po' di elaborazione
        const response = {
          success: true,
          echo: body,
          mockResponse: 'Risposta di test dal mock server',
          processedAt: new Date().toISOString(),
          requestSize: rawBuffer.length,
        };
        
        console.log('[MOCK] ✓ Invio risposta di successo');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(response, null, 2));
      } catch (err) {
        console.error('[MOCK] ✗ Errore parsing JSON:', err.message);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ 
          error: 'JSON non valido',
          details: err.message 
        }));
      }
    });
  } else if (req.method === 'GET') {
    console.log('[MOCK] Health check richiesto');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
      status: 'healthy',
      server: 'mock-server',
      message: 'Mock server attivo',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    }));
  } else {
    res.writeHead(405, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Metodo non supportato' }));
  }
});

server.listen(MOCK_PORT, () => {
  console.log(`✅ Mock server in ascolto su http://localhost:${MOCK_PORT}`);
  console.log(`🔑 Secret configurato: ${SECRET === 'changeme' ? 'NO (usando default)' : 'SÌ'}`);
  console.log(`📝 Endpoints disponibili:`);
  console.log(`   GET  /       → Health check`);
  console.log(`   POST /       → Echo con verifica firma`);
});