#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${1:-}"
HOSTNAME_FQDN="${2:-}"

if [[ -z "$DOMAIN" || -z "$HOSTNAME_FQDN" ]]; then
  echo "usage: $0 <domain> <hostname-fqdn>"
  echo "example: $0 example.com mail.example.com"
  exit 1
fi

cat <<EOF
Sherwood send-only mail scaffold

Recommended packages:
  apt-get update
  apt-get install -y postfix opendkim opendkim-tools mailutils

Suggested Postfix identity:
  myhostname = $HOSTNAME_FQDN
  myorigin = $DOMAIN
  inet_interfaces = loopback-only
  mydestination =
  relayhost =

Suggested DNS records:
  A/AAAA: $HOSTNAME_FQDN -> your VPS IP
  PTR/rDNS: your VPS IP -> $HOSTNAME_FQDN
  SPF: v=spf1 mx -all
  DMARC: v=DMARC1; p=none; rua=mailto:dmarc@$DOMAIN

OpenDKIM:
  mkdir -p /etc/opendkim/keys/$DOMAIN
  opendkim-genkey -b 2048 -d $DOMAIN -D /etc/opendkim/keys/$DOMAIN -s mail -v
  chown opendkim:opendkim /etc/opendkim/keys/$DOMAIN/mail.private

Publish this DKIM TXT record:
  selector: mail._domainkey.$DOMAIN
  value: copy from /etc/opendkim/keys/$DOMAIN/mail.txt

Sherwood config:
  email.transport = sendmail
  email.sendmailPath = /usr/sbin/sendmail
  email.from = sherwood@$DOMAIN

After configuration:
  systemctl restart opendkim postfix
  /usr/sbin/sendmail -bv postmaster@$DOMAIN
EOF
