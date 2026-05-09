#!/bin/bash

# Start ChromaDB server with the project's memory path
# This requires the 'chromadb' python package: pip install chromadb

echo "Starting ChromaDB server on http://localhost:8000..."
echo "Data path: ./data/memories"

chroma run --path ./data/memories --port 8000
