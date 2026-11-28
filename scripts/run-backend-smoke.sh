#!/bin/bash
cd ~/workspace/secondboot/backend
node dist/server.js > /tmp/sb3.log 2>&1 &
echo $! > /tmp/sb3.pid
