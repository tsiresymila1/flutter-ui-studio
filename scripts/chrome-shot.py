#!/usr/bin/env python3
"""Runs headless Chrome with a hard timeout; some Flutter pages keep the virtual clock busy."""
import os
import subprocess
import sys

timeout = float(os.environ.get("CHROME_SHOT_TIMEOUT", "25"))
process = subprocess.Popen(sys.argv[1:], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    code = process.wait(timeout=timeout)
except subprocess.TimeoutExpired:
    process.kill()
    process.wait()
    sys.exit(124)
sys.exit(code)
