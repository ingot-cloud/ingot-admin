"""站点证书只在显式操作时生成。签发目录不随包分发。"""
import datetime as dt
import ipaddress
import tempfile
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
from cryptography.x509.verification import PolicyBuilder, Store

from site_profile import require

UTC = dt.timezone.utc
PEM = serialization.Encoding.PEM


def identity(host):
    try:
        return x509.IPAddress(ipaddress.ip_address(host))
    except ValueError:
        return x509.DNSName(host)


def secret(path):
    require(not path.is_symlink() and path.is_file() and not path.stat().st_mode & 0o077,
            "私钥需为独立常规文件，权限 0600 或 0400")
    return serialization.load_pem_private_key(path.read_bytes(), password=None)


def save_pair(folder, key, certs, ca, name):
    if name == "ca" and folder.is_dir():
        if folder.is_symlink() or any(folder.iterdir()):
            raise FileExistsError("CA 目录必须为空")
    else:
        folder.mkdir(mode=0o700, parents=True, exist_ok=False)
    (folder / (name + ".key")).write_bytes(key.private_bytes(
        PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    (folder / (name + ".key")).chmod(0o600)
    (folder / (name + ".crt")).write_bytes(b"".join(cert.public_bytes(PEM) for cert in certs))
    if ca:
        (folder / "ca.crt").write_bytes(b"".join(cert.public_bytes(PEM) for cert in ca))


def subject(cn):
    return x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, cn)])


def build(key, cn, days):
    now = dt.datetime.now(UTC)
    return (x509.CertificateBuilder().subject_name(subject(cn)).public_key(key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(minutes=5))
            .not_valid_after(now + dt.timedelta(days=days))
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(key.public_key()), False))


def init_ca(directory):
    key = ec.generate_private_key(ec.SECP256R1())
    cn = "Ingot private site CA"
    cert = (build(key, cn, 3650).issuer_name(subject(cn))
            .add_extension(x509.BasicConstraints(ca=True, path_length=0), True)
            .add_extension(x509.KeyUsage(False, False, False, False, False, True, True, False, False), True)
            .sign(key, hashes.SHA256()))
    save_pair(directory, key, [cert], None, "ca")
    print("请独立核对 CA SHA-256", cert.fingerprint(hashes.SHA256()).hex())


def verify(folder, hosts, minimum=0):
    chain = x509.load_pem_x509_certificates((folder / "server.crt").read_bytes())
    roots = x509.load_pem_x509_certificates((folder / "ca.crt").read_bytes())
    require(chain and roots and all(c.extensions.get_extension_for_class(x509.BasicConstraints).value.ca for c in roots),
            "信任文件必须为 CA 公钥证书")
    key = secret(folder / "server.key")
    require(key.public_key() == chain[0].public_key(), "证书与私钥不匹配")
    deadline = dt.datetime.now(UTC) + dt.timedelta(days=minimum)
    policy = PolicyBuilder().store(Store(roots))
    for host in set(hosts):
        verified = policy.build_server_verifier(identity(host)).verify(chain[0], chain[1:])
        require(all(c.not_valid_after_utc > deadline for c in verified), "证书链即将过期，请更换")
    return chain[0].not_valid_after_utc.isoformat()


def provision(site, state, args):
    require(site.standalone, "外部代理自行管理证书")
    ca = args.ca_dir.resolve() if args.ca_dir else None
    if ca:
        require(state != ca and state not in ca.parents and ca not in state.parents,
                "CA 签发目录和部署状态目录须相互独立")
    if args.action == "init-ca":
        require(ca and site.tls["mode"] == "PRIVATE_CA", "请选择 PRIVATE_CA 并指定新 --ca-dir")
        return init_ca(ca)
    hosts = sorted(set(site.hosts.values()))
    if args.action == "issue":
        require(ca and site.tls["mode"] == "PRIVATE_CA" and 1 <= args.days <= 397,
                "签发需要独立 --ca-dir 和 1 至 397 天有效期")
        issuer = x509.load_pem_x509_certificate((ca / "ca.crt").read_bytes())
        signing_key = secret(ca / "ca.key")
        require(issuer.public_key() == signing_key.public_key() and
                issuer.not_valid_after_utc > dt.datetime.now(UTC) + dt.timedelta(days=args.days),
                "CA 不匹配或有效期不足")
        key = ec.generate_private_key(ec.SECP256R1())
        leaf = (build(key, hosts[0][:64], args.days).issuer_name(issuer.subject)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), True)
                .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(issuer.public_key()), False)
                .add_extension(x509.KeyUsage(True, False, False, False, False, False, False, False, False), True)
                .add_extension(x509.SubjectAlternativeName([identity(h) for h in hosts]), False)
                .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), False)
                .sign(signing_key, hashes.SHA256()))
        chain, roots = [leaf], [issuer]
    else:
        require(site.tls["mode"] == "IMPORT" and args.chain and args.key and args.roots,
                "导入需要 IMPORT、--chain、--key、--roots")
        key = secret(args.key)
        chain = x509.load_pem_x509_certificates(args.chain.read_bytes())
        roots = x509.load_pem_x509_certificates(args.roots.read_bytes())
    require(chain and roots, "服务器证书与信任链不可为空")
    version = chain[0].fingerprint(hashes.SHA256()).hex()[:24]
    directory = state / "tls"
    directory.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=directory) as tmp:
        pending = Path(tmp) / "new"
        save_pair(pending, key, chain, roots, "server")
        expiry = verify(pending, hosts)
        pending.rename(directory / version)
    print("证书版本", version, "到期", expiry)
    print("部署时使用 --cert", version)
    return version
