#!/usr/bin/env python3
"""Test disk cache backend for hydro-lines mapcache.
Starts serve.py, tests the /cache/* endpoints, then kills the server.
"""
import os
import sys
import time
import json
import hashlib
import tempfile
import subprocess
import socket
from pathlib import Path

def find_free_port():
    """Find a free port to bind to."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]

def sha256_key(key):
    """Compute SHA256 hash of a key."""
    return hashlib.sha256(key.encode('utf-8')).hexdigest()

def test_disk_cache():
    """Run all disk cache tests."""
    # Find a free port
    port = find_free_port()
    print(f"Using port {port}")

    # Create temp cache dir
    cache_dir = tempfile.mkdtemp(prefix='hydro-lines-test-')
    os.environ['HL_CACHE_DIR'] = cache_dir
    os.environ['HL_CACHE_CAP'] = '1000'  # Small cap for eviction test

    try:
        # Start server
        print("Starting server...")
        server = subprocess.Popen(
            [sys.executable, 'tools/serve.py', str(port)],
            cwd='.',
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            env=os.environ.copy()
        )

        # Wait for server to start
        time.sleep(1)

        # Test 1: GET /cache/stats
        print("Test 1: GET /cache/stats")
        response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', f'http://127.0.0.1:{port}/cache/stats'],
            capture_output=True
        )
        if response.returncode != 0:
            print(f"FAIL: curl failed: {response.stderr.decode()}")
            return False
        code = response.stdout.decode().strip().split('\n')[-1]
        if code != '200':
            print(f"FAIL: Expected 200, got {code}")
            return False
        stats = json.loads(response.stdout.decode().split('\n')[0])
        if stats['dir'] != cache_dir:
            print(f"FAIL: Expected dir {cache_dir}, got {stats['dir']}")
            return False
        print("PASS")

        # Test 2: PUT then GET round trip
        print("Test 2: PUT/GET round trip")
        test_key = 'v1:terrarium:1/2/3'
        test_data = b'terrain tile data'
        test_type = 'image/png'

        # PUT
        put_response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', '-X', 'PUT',
             '-H', 'Host: 127.0.0.1',
             '-H', f'Content-Type: {test_type}',
             '--data-binary', test_data.hex(),
             f'http://127.0.0.1:{port}/cache/put?key={test_key}'],
            capture_output=True
        )
        put_code = put_response.stdout.decode().strip().split('\n')[-1]
        if put_code != '200':
            print(f"FAIL: PUT returned {put_code}")
            return False

        # GET
        get_response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', f'http://127.0.0.1:{port}/cache/get?key={test_key}'],
            capture_output=True
        )
        get_code = get_response.stdout.decode().strip().split('\n')[-1]
        if get_code != '200':
            print(f"FAIL: GET returned {get_code}")
            return False
        retrieved_data = bytes.fromhex(get_response.stdout.decode().split('\n')[0])
        if retrieved_data != test_data:
            print(f"FAIL: Data mismatch")
            return False
        print("PASS")

        # Test 3: Bad key (esri: prefix)
        print("Test 3: Bad key (esri: prefix)")
        bad_key = 'v1:esri:1/2/3'
        response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', '-X', 'PUT',
             '-H', 'Host: 127.0.0.1',
             '--data-binary', 'data',
             f'http://127.0.0.1:{port}/cache/put?key={bad_key}'],
            capture_output=True
        )
        code = response.stdout.decode().strip().split('\n')[-1]
        if code != '400':
            print(f"FAIL: Expected 400 for esri key, got {code}")
            return False
        print("PASS")

        # Test 4: Invalid Host header
        print("Test 4: Invalid Host header")
        response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', '-X', 'PUT',
             '-H', 'Host: evil.com',
             '--data-binary', 'data',
             f'http://127.0.0.1:{port}/cache/put?key={test_key}'],
            capture_output=True
        )
        code = response.stdout.decode().strip().split('\n')[-1]
        if code != '403':
            print(f"FAIL: Expected 403 for invalid host, got {code}")
            return False
        print("PASS")

        # Test 5: Eviction with small cap
        print("Test 5: Eviction with small cap")
        # Add more items to trigger eviction
        for i in range(5):
            key = f'v1:terrarium:test/{i}'
            data = b'x' * 500  # Each item ~500 bytes
            subprocess.run(
                ['curl', '-s', '-X', 'PUT',
                 '-H', 'Host: 127.0.0.1',
                 '--data-binary', data.hex(),
                 f'http://127.0.0.1:{port}/cache/put?key={key}'],
                capture_output=True
            )

        # Check stats
        response = subprocess.run(
            ['curl', '-s', f'http://127.0.0.1:{port}/cache/stats'],
            capture_output=True
        )
        stats = json.loads(response.stdout)
        # With 1000 byte cap and 6 items of ~500 bytes each, some should be evicted
        if stats['count'] >= 6:
            print(f"FAIL: Expected eviction, got {stats['count']} items")
            return False
        print("PASS")

        # Test 6: Clear cache
        print("Test 6: Clear cache")
        response = subprocess.run(
            ['curl', '-s', '-w', '\n%{http_code}', '-X', 'POST',
             '-H', 'Host: 127.0.0.1',
             f'http://127.0.0.1:{port}/cache/clear'],
            capture_output=True
        )
        code = response.stdout.decode().strip().split('\n')[-1]
        if code != '200':
            print(f"FAIL: Clear returned {code}")
            return False

        response = subprocess.run(
            ['curl', '-s', f'http://127.0.0.1:{port}/cache/stats'],
            capture_output=True
        )
        stats = json.loads(response.stdout)
        if stats['count'] != 0:
            print(f"FAIL: Expected 0 items after clear, got {stats['count']}")
            return False
        print("PASS")

        return True

    finally:
        # Clean up
        server.terminate()
        server.wait(timeout=5)
        # Verify server is stopped
        time.sleep(0.5)
        try:
            subprocess.run(['curl', '-s', f'http://127.0.0.1:{port}/cache/stats'],
                          timeout=1, check=False)
            print("FAIL: Server still running")
            return False
        except subprocess.TimeoutExpired:
            pass
        except:
            pass

        # Clean up cache dir
        import shutil
        shutil.rmtree(cache_dir, ignore_errors=True)

if __name__ == '__main__':
    if test_disk_cache():
        print("DISKCACHE PASS")
        sys.exit(0)
    else:
        print("DISKCACHE FAIL")
        sys.exit(1)
