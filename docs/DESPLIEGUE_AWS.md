# Despliegue en AWS (AWS Academy Learner Lab) — TrackStore

**Documentos de referencia:** [INFRAESTRUCTURA.md](INFRAESTRUCTURA.md) | [`deploy/aws/desplegar.sh`](../deploy/aws/desplegar.sh)

---

## 1. Arquitectura en AWS

```
 Internet ──► IP elástica :80 ──► EC2 Ubuntu 24.04 (t3.small, 20 GB gp3)
                                    └─ Docker Compose
                                        ├─ app  (FastAPI + frontend, puerto 80)
                                        └─ db   (PostgreSQL 16, solo red interna)
```

| Recurso | Configuración |
| :--- | :--- |
| Región | `us-east-1` (única permitida en el Learner Lab junto a `us-west-2`) |
| EC2 | Ubuntu 24.04 LTS, `t3.small` (2 vCPU, 2 GB RAM), disco gp3 de 20 GB, IMDSv2 obligatorio |
| Grupo de seguridad `trackstore-sg` | Entrada: TCP 80 (web) y TCP 22 (SSH con la llave `vockey`). PostgreSQL **no** se expone. |
| IP elástica | Dirección fija: no cambia entre sesiones del lab |
| Rol | `LabInstanceProfile` (provisto por el Learner Lab) |

Costo aproximado: unos USD 0.02 por hora de `t3.small` encendida, más el disco (≈ USD 1.6 al mes). El saldo de USD 50 alcanza de sobra.

## 2. Desplegar (una sola vez)

1. En AWS Academy, abra el **Learner Lab** y pulse **Start Lab**. Espere a que el punto junto a "AWS" esté **verde**.
2. En la terminal del lab ejecute:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/desplegar.sh | bash
   ```
3. En unos 5–10 minutos el script muestra la **URL** (`http://IP-ELÁSTICA`) y una **contraseña aleatoria** para `admin`, `almacen1`, `cajero1` y `cajero2`. Cámbiela en **Mi perfil**.

Qué hace el script: crea el grupo de seguridad, lanza la instancia con un *user data* que instala Docker (script oficial `get.docker.com`), clona este repositorio, genera un `.env` con contraseñas de base de datos aleatorias, levanta `docker compose` en el puerto 80 y reemplaza las contraseñas de demostración (que son públicas en el repositorio) por una aleatoria.

## 2.1 Dominio y HTTPS (opcional, recomendado)

1. En [DuckDNS](https://www.duckdns.org) (gratis) cree un subdominio, por ejemplo `trackstore.duckdns.org`, y apúntelo a la IP elástica.
2. Con el lab iniciado, en **CloudShell** ejecute:
   ```bash
   curl -fsSL https://raw.githubusercontent.com/hebexort771/TrackStore/main/deploy/aws/habilitar_https.sh | DOMINIO=trackstore.duckdns.org bash
   ```
El script abre el puerto 443, actualiza el servidor y levanta **Caddy** (`docker-compose.https.yml`) como proxy inverso: obtiene y renueva solo un certificado gratuito de Let's Encrypt, redirige `http://` a `https://`, activa la cookie de sesión `Secure` y pasa la IP real del cliente a la auditoría. La app deja de publicarse directamente.

## 3. Uso en sesiones siguientes del lab

- Al terminar la sesión (4 horas o **End Lab**), AWS **apaga** la instancia; los datos se conservan en el disco.
- Al volver: **Start Lab** y ejecute el **mismo comando** del paso 2. Detecta la instancia existente, la enciende y muestra la URL; los contenedores se reinician solos (`restart: unless-stopped`).

## 4. Administración por SSH

En el Learner Lab: **AWS Details → Download PEM** (`labsuser.pem`).
```bash
chmod 400 labsuser.pem
ssh -i labsuser.pem ubuntu@IP-ELÁSTICA
sudo cat /root/trackstore_credenciales.txt        # contraseña inicial
cd /opt/TrackStore && sudo docker compose ps      # estado
sudo docker compose logs -f app                   # registros
```

**Actualizar a la última versión del repositorio:**
```bash
cd /opt/TrackStore && sudo git pull && sudo docker compose up -d --build
```

**Respaldo:** desde el Dashboard (*Descargar respaldo de BD*) o `sudo docker compose exec db pg_dump -U trackstore_admin -d trackstore > respaldo.sql`.

## 5. Seguridad

- La app queda accesible desde internet por HTTP: cambie la contraseña inicial y cree usuarios propios.
- Para restringir el acceso solo a la red del instituto, edite el grupo `trackstore-sg` y reemplace `0.0.0.0/0` por la IP pública del aula.
- PostgreSQL no tiene puerto publicado; la app usa el rol de mínimo privilegio `trackstore_app`.
- Para HTTPS se necesita un dominio; queda fuera del alcance del Learner Lab.

## 6. Eliminar todo (al terminar el curso)

```bash
ID=$(aws ec2 describe-instances --filters Name=tag:Name,Values=trackstore --query 'Reservations[0].Instances[0].InstanceId' --output text)
EIP=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=trackstore --query 'Addresses[0].AllocationId' --output text)
aws ec2 terminate-instances --instance-ids $ID && aws ec2 wait instance-terminated --instance-ids $ID
aws ec2 release-address --allocation-id $EIP
aws ec2 delete-security-group --group-name trackstore-sg
```
