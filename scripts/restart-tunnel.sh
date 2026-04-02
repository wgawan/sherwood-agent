#!/usr/bin/env bash
set -euo pipefail
systemctl restart cloudflared.service
echo "cloudflared restarted"
