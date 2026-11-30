#!/bin/bash
# =============================================================================
# TrackStore — activar dominio + HTTPS en la instancia de AWS (ejecutar en CloudShell)
#   curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/habilitar_https.sh | DOMINIO=trackstore.duckdns.org bash
# Requisitos: el dominio ya apunta a la IP elástica de la instancia "trackstore".
# =============================================================================
set -uo pipefail
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}" AWS_PAGER=""
: "${DOMINIO:?Uso: DOMINIO=midominio.duckdns.org bash habilitar_https.sh}"
info()  { echo -e "\033[1;36m[TrackStore]\033[0m $*"; }
error() { echo -e "\033[1;31m[ERROR]\033[0m $*"; exit 1; }

ID=$(aws ec2 describe-instances --filters Name=tag:Name,Values=trackstore Name=instance-state-name,Values=running \
  --query 'Reservations[0].Instances[0].InstanceId' --output text)
[ -z "$ID" ] || [ "$ID" = "None" ] && error "No hay una instancia 'trackstore' encendida. Inicia el lab y espera 1–2 minutos."
IP=$(aws ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)
info "Instancia $ID con IP $IP"

RESUELVE=$(getent hosts "$DOMINIO" | awk '{print $1}' | head -1)
[ "$RESUELVE" = "$IP" ] || error "$DOMINIO apunta a '${RESUELVE:-nada}' y no a $IP. Corrige el registro en DuckDNS."

SG=$(aws ec2 describe-security-groups --group-names trackstore-sg --query 'SecurityGroups[0].GroupId' --output text)
aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 443 --cidr 0.0.0.0/0 >/dev/null 2>&1 \
  && info "Puerto 443 (HTTPS) abierto" || info "Puerto 443 ya estaba abierto"

COMANDOS="set -e; cd /opt/TrackStore; git pull --ff-only; \
grep -q '^DOMINIO=' .env && sed -i 's/^DOMINIO=.*/DOMINIO=$DOMINIO/' .env || echo 'DOMINIO=$DOMINIO' >> .env; \
docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build --remove-orphans; \
docker compose -f docker-compose.yml -f docker-compose.https.yml ps"

ejecutado=0
if [ "$(aws ssm describe-instance-information --filters Key=InstanceIds,Values="$ID" --query 'length(InstanceInformationList)' --output text 2>/dev/null)" = "1" ]; then
  info "Aplicando cambios en el servidor (SSM)…"
  CMD=$(aws ssm send-command --instance-ids "$ID" --document-name AWS-RunShellScript \
        --parameters "commands=[\"$COMANDOS\"]" --query Command.CommandId --output text) && {
    aws ssm wait command-executed --command-id "$CMD" --instance-id "$ID" 2>/dev/null
    aws ssm get-command-invocation --command-id "$CMD" --instance-id "$ID" --query '[Status,StandardOutputContent,StandardErrorContent]' --output text | tail -15
    ejecutado=1; }
fi
if [ "$ejecutado" = 0 ]; then
  info "Aplicando cambios en el servidor (EC2 Instance Connect)…"
  rm -f /tmp/ts_key /tmp/ts_key.pub; ssh-keygen -q -t ed25519 -N '' -f /tmp/ts_key
  aws ec2-instance-connect send-ssh-public-key --instance-id "$ID" --instance-os-user ubuntu \
      --ssh-public-key file:///tmp/ts_key.pub >/dev/null || error "No se pudo conectar al servidor."
  ssh -i /tmp/ts_key -o StrictHostKeyChecking=no -o ConnectTimeout=15 ubuntu@"$IP" "sudo bash -c \"$COMANDOS\"" \
      || error "Falló la actualización en el servidor."
  rm -f /tmp/ts_key /tmp/ts_key.pub
fi

info "Esperando el certificado HTTPS de Let's Encrypt…"
for i in $(seq 1 30); do
  if curl -fsS -m 8 "https://$DOMINIO/api/salud" >/dev/null 2>&1; then
    info "================================================================"
    info " LISTO → https://$DOMINIO"
    info " (http:// redirige automáticamente a https://)"
    info "================================================================"
    exit 0
  fi
  sleep 10
done
error "HTTPS aún no responde. Revisa: sudo docker compose -f docker-compose.yml -f docker-compose.https.yml logs caddy"
