#!/usr/bin/env bash
set -euo pipefail
logrotate -f /etc/logrotate.conf
echo "logs rotated"
