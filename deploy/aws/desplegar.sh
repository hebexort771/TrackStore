#!/bin/bash
# =============================================================================
# TrackStore — despliegue en AWS Academy Learner Lab (EC2 + Docker Compose)
#
# Ejecutar en la terminal del Learner Lab, con el lab INICIADO (punto verde):
#   curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/desplegar.sh | bash
#
# Es idempotente: si la instancia "trackstore" ya existe, solo la enciende y
# muestra la URL. Crea: grupo de seguridad (80 y 22), EC2 Ubuntu 24.04 t3.small
# con 20 GB, IP elástica fija y la app levantada con docker compose en el puerto 80.
# =============================================================================
set -uo pipefail
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"
export AWS_PAGER=""
REPO_URL="${REPO_URL:-https://github.com/hebexort771/TrackStore.git}"
NOMBRE="trackstore"
TIPO="${TIPO_INSTANCIA:-t3.small}"

info()  { echo -e "\033[1;36m[TrackStore]\033[0m $*"; }
error() { echo -e "\033[1;31m[ERROR]\033[0m $*"; exit 1; }

aws sts get-caller-identity >/dev/null 2>&1 || error "No hay credenciales de AWS. ¿Iniciaste el lab (Start Lab) y el punto está en verde?"

ip_de() {  # IP elástica o pública de la instancia
  aws ec2 describe-instances --instance-ids "$1" \
    --query 'Reservations[0].Instances[0].PublicIpAddress' --output text
}

esperar_app() {
  local ip="$1"
  info "Esperando a que TrackStore responda en http://$ip (la primera vez tarda 5–10 min)…"
  for i in $(seq 1 120); do
    if curl -fsS -m 5 "http://$ip/api/salud" >/dev/null 2>&1; then return 0; fi
    sleep 10
  done
  return 1
}

clave_inicial() {
  aws ec2 get-console-output --instance-id "$1" --latest --output text 2>/dev/null \
    | grep -o 'TRACKSTORE_CLAVE=[A-Za-z0-9-]*' | tail -1 | cut -d= -f2
}

# ---------------------------------------------------------------- ¿ya existe?
ID=$(aws ec2 describe-instances \
  --filters "Name=tag:Name,Values=$NOMBRE" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
  --query 'Reservations[*].Instances[*].InstanceId' --output text | awk '{print $1}')

if [ -n "$ID" ] && [ "$ID" != "None" ]; then
  ESTADO=$(aws ec2 describe-instances --instance-ids "$ID" --query 'Reservations[0].Instances[0].State.Name' --output text)
  info "La instancia $ID ya existe (estado: $ESTADO)."
  if [ "$ESTADO" = "stopped" ] || [ "$ESTADO" = "stopping" ]; then
    aws ec2 wait instance-stopped --instance-ids "$ID"
    info "Encendiéndola…"
    aws ec2 start-instances --instance-ids "$ID" >/dev/null
  fi
  aws ec2 wait instance-running --instance-ids "$ID"
  IP=$(ip_de "$ID")
  esperar_app "$IP" && info "LISTO → http://$IP" || info "La app aún no responde; espera un par de minutos y abre http://$IP"
  exit 0
fi

# ---------------------------------------------------------------- red y seguridad
VPC=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
[ "$VPC" = "None" ] && error "No se encontró la VPC por defecto."
SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=trackstore-sg Name=vpc-id,Values="$VPC" \
  --query 'SecurityGroups[0].GroupId' --output text)
if [ "$SG" = "None" ] || [ -z "$SG" ]; then
  SG=$(aws ec2 create-security-group --group-name trackstore-sg --vpc-id "$VPC" \
    --description "TrackStore: web (80) y SSH (22)" --query GroupId --output text) || error "No se pudo crear el grupo de seguridad."
  aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 80 --cidr 0.0.0.0/0 >/dev/null
  aws ec2 authorize-security-group-ingress --group-id "$SG" --protocol tcp --port 22 --cidr 0.0.0.0/0 >/dev/null
  info "Grupo de seguridad creado: $SG (puertos 80 y 22)"
fi

# AMI oficial de Ubuntu 24.04 publicada por Canonical como parámetro público de SSM
AMI=$(aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id \
  --query Parameter.Value --output text 2>/dev/null)
if [ -z "$AMI" ] || [ "$AMI" = "None" ]; then
  AMI=$(aws ec2 describe-images --owners 099720108477 \
    --filters "Name=name,Values=ubuntu/images/*ubuntu-noble-24.04-amd64-server-*" "Name=state,Values=available" \
    --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text)
fi
{ [ -z "$AMI" ] || [ "$AMI" = "None" ]; } && error "No se encontró la imagen de Ubuntu 24.04."
info "Imagen Ubuntu 24.04: $AMI"

# ---------------------------------------------------------------- script de arranque de la instancia
DATOS=$(mktemp)
cat > "$DATOS" <<'USERDATA'
#!/bin/bash
set -x
export DEBIAN_FRONTEND=noninteractive
consola() { echo "$*"; echo "$*" > /dev/console 2>/dev/null || true; }
consola "TRACKSTORE_ESTADO=instalando_docker"
curl -fsSL https://get.docker.com | sh
systemctl enable --now docker
apt-get install -y git openssl
git clone --depth 1 __REPO_URL__ /opt/TrackStore
cd /opt/TrackStore
cp .env.example .env
sed -i "s/^DB_ADMIN_PASSWORD=.*/DB_ADMIN_PASSWORD=$(openssl rand -hex 16)/" .env
sed -i "s/^APP_DB_PASSWORD=.*/APP_DB_PASSWORD=$(openssl rand -hex 16)/" .env
sed -i "s/^PUERTO=.*/PUERTO=80/" .env
chmod 600 .env
consola "TRACKSTORE_ESTADO=construyendo"
docker compose up -d --build
for i in $(seq 1 120); do curl -fsS http://localhost/api/salud && break; sleep 5; done
# Las contraseñas de demostración son públicas (están en el repo): se reemplazan por una aleatoria.
CLAVE="Ts-$(openssl rand -hex 6)"
docker compose exec -T -e CLAVE_NUEVA="$CLAVE" app python - <<'PY'
import os
from sqlalchemy import update
from app.db import FabricaSesion
from app.modelos import Usuario
from app.seguridad import hashear_contrasena
h = hashear_contrasena(os.environ["CLAVE_NUEVA"])
with FabricaSesion() as db:
    db.execute(update(Usuario).values(password_hash=h))
    db.commit()
PY
umask 077
echo "Contraseña inicial de admin, almacen1, cajero1 y cajero2: $CLAVE" > /root/trackstore_credenciales.txt
consola "TRACKSTORE_CLAVE=$CLAVE"
consola "TRACKSTORE_ESTADO=listo"
USERDATA
sed -i "s#__REPO_URL__#$REPO_URL#" "$DATOS"

# ---------------------------------------------------------------- crear la instancia
info "Creando la instancia EC2 ($TIPO)…"
lanzar() {
  aws ec2 run-instances --image-id "$AMI" --instance-type "$TIPO" --count 1 \
    --key-name vockey --security-group-ids "$SG" "$@" \
    --block-device-mappings '[{"DeviceName":"/dev/sda1","Ebs":{"VolumeSize":20,"VolumeType":"gp3"}}]' \
    --metadata-options HttpTokens=required \
    --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NOMBRE}]" \
    --user-data "file://$DATOS" --query 'Instances[0].InstanceId' --output text
}
ID=$(lanzar --iam-instance-profile Name=LabInstanceProfile 2>/dev/null) || ID=$(lanzar) || error "No se pudo crear la instancia EC2."
rm -f "$DATOS"
info "Instancia $ID creada. Esperando a que encienda…"
aws ec2 wait instance-running --instance-ids "$ID"

# ---------------------------------------------------------------- IP fija (elástica)
EIP=$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=$NOMBRE}]" \
  --query AllocationId --output text 2>/dev/null)
if [ -n "$EIP" ] && [ "$EIP" != "None" ]; then
  aws ec2 associate-address --instance-id "$ID" --allocation-id "$EIP" >/dev/null && info "IP elástica asociada (no cambia entre sesiones del lab)."
else
  info "No se pudo reservar una IP elástica; se usará la IP pública (cambia al reiniciar el lab)."
fi
sleep 5
IP=$(ip_de "$ID")

# ---------------------------------------------------------------- esperar y mostrar
if esperar_app "$IP"; then
  CLAVE=""
  for i in $(seq 1 30); do CLAVE=$(clave_inicial "$ID"); [ -n "$CLAVE" ] && break; sleep 10; done
  echo ""
  info "================================================================"
  info " TrackStore desplegado en AWS"
  info "   URL:        http://$IP"
  info "   Usuarios:   admin · almacen1 · cajero1 · cajero2"
  if [ -n "$CLAVE" ]; then
    info "   Contraseña: $CLAVE   (cámbiela en Mi perfil)"
  else
    info "   Contraseña: ssh -i labsuser.pem ubuntu@$IP 'sudo cat /root/trackstore_credenciales.txt'"
  fi
  info "================================================================"
else
  info "La app no respondió a tiempo. Revisa el avance con:"
  info "  aws ec2 get-console-output --instance-id $ID --latest --output text | tail -40"
  exit 1
fi
