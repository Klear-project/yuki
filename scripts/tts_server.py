import sys
import os

# Optimize ONNX Runtime for CPU before imports
os.environ["OMP_NUM_THREADS"] = "4"
os.environ["ONNXRUNTIME_INTRA_OP_NUM_THREADS"] = "4"

import json
import base64
import io
from http.server import BaseHTTPRequestHandler, HTTPServer
import soundfile as sf

# Try to import kokoro_onnx
try:
    from kokoro_onnx import Kokoro
except ImportError:
    print("kokoro-onnx not installed. Please install it with: pip install kokoro-onnx soundfile")
    sys.exit(1)

# Initialize Kokoro
MODEL_PATH = "data/models/kokoro-v1.0-quant.onnx"
VOICES_PATH = "data/models/voices-v1.0.bin"

if not os.path.exists(MODEL_PATH) or not os.path.exists(VOICES_PATH):
    print(f"Model files not found at {MODEL_PATH} or {VOICES_PATH}")
    sys.exit(1)

print(f"Loading Kokoro model ({MODEL_PATH})...")
kokoro = Kokoro(MODEL_PATH, VOICES_PATH)
print("Model loaded successfully.")

class TTSHandler(BaseHTTPRequestHandler):
    def do_POST(self):
        content_length = int(self.headers['Content-Length'])
        post_data = self.rfile.read(content_length)
        data = json.loads(post_data.decode('utf-8'))
        
        text = data.get('text', '')
        voice = data.get('voice', 'af_heart')
        speed = data.get('speed', 1.0)
        lang = data.get('lang', 'en-us')
        
        if not text:
            self.send_response(400)
            self.end_headers()
            return
            
        print(f"Generating TTS for: {text[:50]}... [Voice: {voice}]")
        
        try:
            samples, sample_rate = kokoro.create(
                text, 
                voice=voice, 
                speed=speed, 
                lang=lang
            )
            
            # Write to buffer
            buffer = io.BytesIO()
            sf.write(buffer, samples, sample_rate, format='WAV')
            buffer.seek(0)
            
            audio_base64 = base64.b64encode(buffer.read()).decode('utf-8')
            
            response = {
                'audio_base64': audio_base64,
                'format': 'wav',
                'sample_rate': sample_rate
            }
            
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(json.dumps(response).encode('utf-8'))
        except Exception as e:
            print(f"Error generating audio: {e}")
            self.send_response(500)
            self.end_headers()
            self.wfile.write(json.dumps({'error': str(e)}).encode('utf-8'))

def run(port=8888):
    server_address = ('', port)
    httpd = HTTPServer(server_address, TTSHandler)
    print(f"Starting TTS server on port {port}...")
    httpd.serve_forever()

if __name__ == '__main__':
    run()
