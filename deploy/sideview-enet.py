#!/usr/bin/env python3
"""Standalone ENET installer for amn_sideview_test, using Python 3.8+ and OpenSSH."""

import argparse
import hashlib
import ipaddress
import json
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import shutil
import subprocess
import sys
import tarfile


APP_ID = "amn_sideview_test"
HERE = Path(__file__).resolve().parent
DEPLOY = "/var/opt/mgu-deploy/mgu-deploy.sh"
CONFIG_FILE = HERE / "sideview-enet.local.json"
DEFAULT_PACKAGE = HERE / "packages" / "amn_sideview_test@0.5.0.mgu"


def read_config(file):
    if not file.exists():
        return {}
    data = json.loads(file.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError("配置文件应为 JSON 对象")
    for key in ("host", "identity", "ip_file", "artifact"):
        if key in data and not isinstance(data[key], str):
            raise ValueError("配置字段应为字符串 " + key)
    return data


def local_path(value, base=HERE):
    path = Path(os.path.expandvars(value.strip().strip('\"'))).expanduser()
    return (base / path).resolve() if not path.is_absolute() else path.resolve()


def load_settings(args):
    file = local_path(args.config)
    settings = read_config(file)
    for key in ("identity", "ip_file", "artifact"):
        if settings.get(key):
            settings[key] = str(local_path(settings[key], file.parent))
    for key in ("host", "identity", "ip_file", "artifact"):
        value = getattr(args, key)
        if value:
            settings[key] = value if key == "host" else str(local_path(value, Path.cwd()))
    if args.host:
        settings["ip_file"] = ""
    settings.setdefault("artifact", str(DEFAULT_PACKAGE))
    return file, settings


def choose_file(label, current, candidates=()):
    choices = sorted({str(p.resolve()) for p in candidates if p.is_file()})
    for index, item in enumerate(choices, 1):
        print("  [{}] {}".format(index, item))
    value = input("{}，可输入路径或编号 [当前 {}] > ".format(label, current or "空")).strip()
    if value.isdigit() and 1 <= int(value) <= len(choices):
        return choices[int(value) - 1]
    return str(local_path(value, Path.cwd())) if value else current


def configure(settings, file):
    desktop = Path.home() / "Desktop"
    projects = [desktop / "local-carplay", desktop / "remote-carplay" / "local-carplay"]
    keys = []
    ips = [Path.home() / ".cache" / "mgu-store" / "last_hu_enet_ip"]
    for project in projects:
        enrollments = project / "idrive7-8-ssh-root" / "data" / "enrollments"
        keys.extend(enrollments.glob("*/id_rsa"))
        keys.extend((project / "idrive7-8-ssh-root" / "dist" / "MGU-SSH" /
                     "data" / "enrollments").glob("*/id_rsa"))
        ips.extend([project / "mgu-store" / "deploy" / "last_hu_enet_ip",
                    project / "update" / "last_hu_enet_ip"])
    settings["identity"] = choose_file("SSH 私钥", settings.get("identity", ""), keys)
    settings["ip_file"] = choose_file("IP 文本文件，内容为一个 IPv4 地址", settings.get("ip_file", ""), ips)
    if not settings["ip_file"]:
        settings["host"] = input("车机 IPv4 [当前 {}] > ".format(settings.get("host", ""))).strip() or settings.get("host", "")
    packages = list((HERE / "packages").glob(APP_ID + "@*.mgu"))
    settings["artifact"] = choose_file("安装包", settings.get("artifact", ""), packages)
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(settings, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("配置已保存 " + str(file))


def connection(settings):
    if not shutil.which("ssh"):
        raise ValueError("需要系统 OpenSSH 客户端 ssh.exe")
    host = settings.get("host", "")
    if settings.get("ip_file"):
        host = Path(settings["ip_file"]).read_text(encoding="utf-8-sig").strip()
    host = str(ipaddress.IPv4Address(host))
    identity = Path(settings.get("identity") or ".")
    if not identity.is_file():
        raise ValueError("请选择有效的 SSH 私钥文件")
    print("车机 IP {}\n密钥文件 {}".format(host, identity))
    known_hosts = HERE / "sideview-enet.known_hosts"
    return ["ssh", "-T", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
            "-o", "StrictHostKeyChecking=accept-new", "-o", "UserKnownHostsFile=" + str(known_hosts),
            "-o", "ConnectTimeout=10", "-o", "ServerAliveInterval=15",
            "-o", "ServerAliveCountMax=3", "-o", "HostKeyAlgorithms=+ssh-rsa",
            "-o", "PubkeyAcceptedKeyTypes=+ssh-rsa", "-i", str(identity), "root@" + host]


def remote(ssh, command, capture=False, stdin=None, timeout=180):
    result = subprocess.run(ssh + [command], stdin=stdin if stdin is not None else subprocess.DEVNULL,
                            stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None, timeout=timeout)
    if result.returncode:
        if capture:
            print(result.stdout.decode("utf-8", errors="replace"))
            print(result.stderr.decode("utf-8", errors="replace"), file=sys.stderr)
        raise RuntimeError("SSH/部署命令返回 {}。请核对车机状态和输出。".format(result.returncode))
    return result.stdout.decode("utf-8", errors="replace").strip() if capture else ""


def inspect_package(file):
    file.seek(0)
    digest = hashlib.sha256()
    for block in iter(lambda: file.read(1024 * 1024), b""):
        digest.update(block)
    size = file.tell()
    file.seek(0)
    with tarfile.open(fileobj=file, mode="r:gz") as archive:
        members = {}
        for item in archive.getmembers():
            path = PurePosixPath(item.name)
            name = str(path)
            if path.is_absolute() or ".." in path.parts or "\\" in item.name:
                raise ValueError("包中存在无效路径 " + item.name)
            if not (item.isfile() or item.isdir()) or name in members:
                raise ValueError("包中存在链接、特殊文件或重复路径 " + item.name)
            if "native" in path.parts or path.name == "component.json" or name.endswith((".service", ".socket")):
                raise ValueError("请选择仅包含测试应用的安装包 " + item.name)
            members[name] = item
        required = ["meta.json", "source/package.json", "source/javascript/app.js",
                    "source/javascript/kit/mgu.js", "source/javascript/kit/canvas.js"]
        for name in required:
            if name not in members or not members[name].isfile():
                raise ValueError("MGU 包缺少文件 " + name)
        def read_json(name):
            if members[name].size > 1024 * 1024:
                raise ValueError("包清单过大 " + name)
            return json.load(archive.extractfile(members[name]))
        meta = read_json("meta.json")
        package = read_json("source/package.json")
        if not isinstance(meta, dict) or not isinstance(package, dict):
            raise ValueError("包清单应为 JSON 对象")
        if meta.get("id") != APP_ID or package.get("name") != APP_ID:
            raise ValueError("安装包的应用 ID 必须为 " + APP_ID)
        version = package.get("version")
        if not isinstance(version, str) or not version or version != meta.get("version"):
            raise ValueError("安装包版本信息不一致")
        if package.get("mguAppStartType") != "manually":
            raise ValueError("测试应用应为手动启动")
        if package.get("mguService") or package.get("requires") or meta.get("requires"):
            raise ValueError("安装包声明了共享服务或组件依赖")
        if "source/node_modules/oap-sdk/index.js" in members:
            sdk = archive.extractfile(members["source/node_modules/oap-sdk/index.js"]).read(2048)
            if b"module.exports = {}" in sdk:
                raise ValueError("安装包包含 SDK 占位桩，需要先重新打包")
    file.seek(0)
    checksum = digest.hexdigest()
    print("应用 {}\n版本 {}\n大小 {} 字节\nSHA256 {}".format(APP_ID, version, size, checksum))
    return checksum, size


def preflight(ssh):
    command = ('test "$(id -u)" = 0 && test -r ' + DEPLOY +
               ' && test -r /var/opt/mgu-deploy/current/mgu-deploy.sh && '
               'test -r /var/opt/mgu-deploy/current/mgu-deploy.js')
    remote(ssh, command, capture=True)


def install(ssh, file, checksum, size):
    folder = remote(ssh, "umask 077 && mktemp -d /tmp/amn-sideview-test.XXXXXXXX", capture=True)
    if not re.fullmatch(r"/tmp/amn-sideview-test\.[A-Za-z0-9]+", folder):
        raise RuntimeError("无法确认车机临时目录 " + folder)
    target = folder + "/" + APP_ID + ".mgu"
    partial = shlex.quote(target + ".partial")
    print("车机临时包 " + target)
    remote(ssh, "umask 077 && cat > " + partial, stdin=file)
    actual = remote(ssh, "wc -c < " + partial, capture=True)
    if actual != str(size):
        raise RuntimeError("车机文件大小校验失败，临时包保留于 " + folder)
    actual = remote(ssh, "sha256sum " + partial, capture=True).split()
    if not actual or actual[0].lower() != checksum:
        raise RuntimeError("车机 SHA256 校验失败，临时包保留于 " + folder)
    remote(ssh, "mv " + partial + " " + shlex.quote(target))
    remote(ssh, "sh " + DEPLOY + " install --artifact " + shlex.quote(target) + " --yes", timeout=5400)
    print("部署器报告安装成功。请从车机应用列表手动启动 " + APP_ID)
    try:
        remote(ssh, "rm -f " + shlex.quote(target) + " && rmdir " + shlex.quote(folder))
    except (RuntimeError, subprocess.TimeoutExpired):
        print("安装已成功，临时包清理待处理 " + folder)


def perform(action, settings, yes):
    if action == "inspect":
        with open(settings["artifact"], "rb") as file:
            inspect_package(file)
        return
    ssh = connection(settings)
    if action == "status":
        preflight(ssh)
        remote(ssh, "sh " + DEPLOY + " status --read-only --json")
        return
    print("操作 {}，目标应用 {}".format(action, APP_ID))
    print("车机部署器可能重启应用管理器，正在运行的小程序可能短暂中断。")
    if action == "install":
        with open(settings["artifact"], "rb") as file:
            print("安装包 " + str(settings["artifact"]))
            checksum, size = inspect_package(file)
            if yes or input("输入 y 执行 > ").strip().lower() == "y":
                preflight(ssh)
                install(ssh, file, checksum, size)
    elif action == "uninstall":
        if yes or input("输入 y 卸载 " + APP_ID + " > ").strip().lower() == "y":
            preflight(ssh)
            remote(ssh, "sh " + DEPLOY + " uninstall " + APP_ID + " --yes", timeout=5400)
            print("部署器报告卸载成功 " + APP_ID)


def main():
    parser = argparse.ArgumentParser(description="Side View 独立 ENET 安装/卸载工具")
    parser.add_argument("action", choices=["menu", "config", "inspect", "status", "install", "uninstall"], nargs="?", default="menu")
    parser.add_argument("--config", default=str(CONFIG_FILE), help="本地 JSON 配置文件")
    parser.add_argument("--host", help="车机 IPv4，覆盖配置中的 IP 文件")
    parser.add_argument("--ip-file", help="存放一个车机 IPv4 地址的文本文件")
    parser.add_argument("--identity", help="SSH 私钥文件路径")
    parser.add_argument("--artifact", help="amn_sideview_test 的 .mgu 安装包路径")
    parser.add_argument("--yes", action="store_true", help="执行已指定的安装或卸载操作")
    args = parser.parse_args()
    file, settings = load_settings(args)
    if args.action == "config":
        configure(settings, file)
    elif args.action != "menu":
        perform(args.action, settings, args.yes)
    else:
        actions = {"1": "config", "2": "inspect", "3": "status", "4": "install", "5": "uninstall"}
        while True:
            print("\nSide View ENET\n1 读取并保存密钥、IP、安装包路径\n2 核对本地安装包\n3 读取车机状态\n4 安装测试应用\n5 卸载测试应用\n0 退出")
            choice = input("> ").strip()
            if choice == "0":
                return
            try:
                if choice == "1":
                    configure(settings, file)
                elif choice in actions:
                    perform(actions[choice], settings, False)
            except (ValueError, OSError, RuntimeError, tarfile.TarError, subprocess.TimeoutExpired) as error:
                print("操作中断 " + str(error), file=sys.stderr)
                print("若已下发安装或卸载，请先读取车机状态确认结果。", file=sys.stderr)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\n操作已中断。若已下发安装或卸载，请先读取车机状态确认结果。", file=sys.stderr)
        sys.exit(130)
    except subprocess.TimeoutExpired:
        print("等待车机超时。若已下发安装或卸载，请先读取车机状态确认结果。", file=sys.stderr)
        sys.exit(1)
    except (ValueError, OSError, RuntimeError, tarfile.TarError) as error:
        print("操作中断 " + str(error), file=sys.stderr)
        sys.exit(1)
