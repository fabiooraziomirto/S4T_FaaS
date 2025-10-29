#!/usr/bin/env python3
"""
Load Balancer IoT Minimale - Deploy funzioni Nuclio
Con firma HMAC-SHA256 per autenticazione
"""
from flask import Flask, request, jsonify
import requests
import logging
import time
import hmac
import hashlib
import os

# Setup logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# Lista dei nodi IoT (edge workers)
NODES = [
    "http://10.42.0.164:50012",  # Proxy 1
]

# Sicurezza - STESSO SECRET PER TUTTI
SHARED_SECRET = os.environ.get('SHARED_SECRET', 'changeme')
SIGNATURE_HEADER = 'x-signature'
TIMESTAMP_HEADER = 'x-signature-timestamp'
TIMESTAMP_TOLERANCE = 300  # 5 minuti

def compute_signature(secret: str, body_bytes: bytes, timestamp: int) -> str:
    msg = body_bytes + b':' + str(timestamp).encode()
    mac = hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()
    return f"sha256={mac}"

def forward_request(node_url, endpoint, raw, timeout=30):
    ts = int(time.time())
    signature = compute_signature(SHARED_SECRET, raw, ts)
    headers = {
        'Content-Type': request.headers.get('Content-Type', 'application/json'),
        SIGNATURE_HEADER: signature,
        TIMESTAMP_HEADER: str(ts)
    }
    
    logger.info(f"Forwarding request a {node_url}{endpoint}")
    logger.debug(f"Headers inviati: {headers}")
    logger.debug(f"Body size: {len(raw)} bytes")
    
    response = requests.post(
        f"{node_url}{endpoint}",
        data=raw,
        headers=headers,
        timeout=timeout
    )
    
    logger.info(f"Risposta da {node_url}: status={response.status_code}")
    
    return response

def get_next_node():
    logger.debug("Cercando nodo disponibile...")
    for node in NODES:
        try:
            r = requests.get(f"{node}/health", timeout=3)
            if r.status_code == 200:
                logger.info(f"Nodo disponibile trovato: {node}")
                return node
        except Exception as e:
            logger.warning(f"Nodo {node} non disponibile: {e}")
            continue
    logger.error("Nessun nodo disponibile!")
    return None

@app.route('/deploy', methods=['POST'])
def deploy_inline():
    logger.info(f"===== NUOVA RICHIESTA /deploy =====")
    logger.info(f"IP client: {request.remote_addr}")
    logger.info(f"Content-Type: {request.headers.get('Content-Type')}")
    
    node_url = get_next_node()
    if not node_url:
        logger.error("Deploy fallito: nessun nodo disponibile")
        return jsonify({'error': 'Nessun nodo disponibile'}), 503
    
    raw = request.get_data()
    if not raw:
        logger.error("Deploy fallito: body mancante")
        return jsonify({'error': 'Body mancante'}), 400
    
    logger.info(f"Body ricevuto: {len(raw)} bytes")
    
    try:
        response = forward_request(node_url, "/deploy", raw, timeout=30)
        logger.info(f"Deploy completato con successo su {node_url}")
        return jsonify({
            'status': 'success' if response.status_code == 200 else 'error',
            'node': node_url,
            'response': response.json() if response.headers.get('content-type', '').startswith('application/json') else response.text
        }), response.status_code
    except Exception as e:
        logger.error(f"Errore durante il forward: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/deploy-github', methods=['POST'])
def deploy_github():
    logger.info(f"===== NUOVA RICHIESTA /deploy-github =====")
    logger.info(f"IP client: {request.remote_addr}")
    logger.info(f"Content-Type: {request.headers.get('Content-Type')}")
    
    node_url = get_next_node()
    if not node_url:
        logger.error("Deploy GitHub fallito: nessun nodo disponibile")
        return jsonify({'error': 'Nessun nodo disponibile'}), 503
    
    raw = request.get_data()
    if not raw:
        logger.error("Deploy GitHub fallito: body mancante")
        return jsonify({'error': 'Body mancante'}), 400
    
    logger.info(f"Body ricevuto: {len(raw)} bytes")
    
    try:
        response = forward_request(node_url, "/deploy-github", raw, timeout=120)
        logger.info(f"Deploy GitHub completato con successo su {node_url}")
        return jsonify({
            'status': 'success' if response.status_code == 200 else 'error',
            'node': node_url,
            'response': response.json() if response.headers.get('content-type', '').startswith('application/json') else response.text
        }), response.status_code
    except Exception as e:
        logger.error(f"Errore durante il forward GitHub: {e}", exc_info=True)
        return jsonify({'error': str(e)}), 500

@app.route('/status', methods=['GET'])
def get_status():
    logger.info("Richiesta status ricevuta")
    return jsonify({
        'status': 'running',
        'nodes': NODES,
        'supported_endpoints': [
            '/deploy',
            '/deploy-github',
            '/status'
        ]
    })

if __name__ == '__main__':
    logger.info("Avvio Load Balancer con firma HMAC...")
    logger.info(f"Nodi configurati: {NODES}")
    logger.info(f"Secret configurato: {'SÌ' if SHARED_SECRET != 'changeme' else 'NO (usando default)'}")
    app.run(
        host='0.0.0.0',
        port=5002,
        debug=False
    )