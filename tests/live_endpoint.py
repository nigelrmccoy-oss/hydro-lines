import os
import subprocess
import time
import requests
import threading
import shutil
import tempfile

# Path to the serve.py script
SERVE_PY = 'tools/serve.py'

# Path to the data/live/now.json file
NOW_JSON = 'data/live/now.json'

# Path to the temporary directory for the fake now.json file
TEMP_DIR = tempfile.mkdtemp()

# Path to the backup of the real now.json file
BACKUP_NOW_JSON = NOW_JSON + '.bak'

# Path to the fake now.json file
FAKE_NOW_JSON = os.path.join(TEMP_DIR, 'now.json')

# Start the serve.py server in a subprocess
def start_server():
    port = 8791  # Choose a free port
    server_process = subprocess.Popen(['python3', SERVE_PY, str(port)], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return server_process, port

# Stop the serve.py server
def stop_server(server_process):
    server_process.terminate()
    server_process.wait()

# Pre-write a fresh fake now.json file
def pre_write_fake_now_json():
    # Backup the real now.json file
    if os.path.exists(NOW_JSON):
        shutil.copy(NOW_JSON, BACKUP_NOW_JSON)
    
    # Create the fake now.json file
    with open(FAKE_NOW_JSON, 'w') as f:
        f.write('{"id": "live", "data": "fake data"}')

# Restore the real now.json file
def restore_real_now_json():
    if os.path.exists(BACKUP_NOW_JSON):
        shutil.move(BACKUP_NOW_JSON, NOW_JSON)

# Make a GET request to the server
def make_get_request(url):
    response = requests.get(url)
    return response.status_code, response.json()

# Test the /api/live endpoint
def test_live_endpoint():
    # Start the server
    server_process, port = start_server()
    
    # Pre-write the fake now.json file
    pre_write_fake_now_json()
    
    # Make a GET request to /api/live
    status_code, json_data = make_get_request(f'http://127.0.0.1:{port}/api/live')
    
    # Assert the response is 200 and the JSON id is 'live'
    assert status_code == 200
    assert json_data['id'] == 'live'
    
    # Make a GET request to /data/private/x
    status_code, json_data = make_get_request(f'http://127.0.0.1:{port}/data/private/x')
    
    # Assert the response is 404
    assert status_code == 404
    
    # Restore the real now.json file
    restore_real_now_json()
    
    # Stop the server
    stop_server(server_process)

# Run the test
if __name__ == '__main__':
    test_live_endpoint()
