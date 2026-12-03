"""Resolve connected MT5 identities locally; no terminal paths come from the portal."""
from __future__ import annotations
import base64
import copy
import ctypes
import getpass
import json
import os
from pathlib import Path
import shutil
import sys
import uuid
from copy_bot import Blocked, MT5, atomic_json, exclusive, validate_config

HOME = Path(os.environ.get('LOCALAPPDATA', str(Path.home())))
DATA = HOME / 'OLFXCopy'
CONNECT = HOME / 'OLFXConnect'


class DemoAuthorizationRequired(Blocked):
    pass


def account_id(value):
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, TypeError, AttributeError) as exc:
        raise Blocked('Identificador de cuenta no válido') from exc


def local_config():
    """The installer runs under the same Windows user as the existing connector."""
    path = CONNECT / 'settings.json'
    try:
        value = json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError) as exc:
        raise Blocked('No se encontró la vinculación de OLFX Connect en este usuario de Windows') from exc
    if not isinstance(value.get('agent_token'), str) or len(value['agent_token']) < 40:
        raise Blocked('La vinculación de OLFX Connect está incompleta')
    template = Path(value.get('mt5_path', ''))
    if not template.is_file() or template.name.lower() != 'terminal64.exe':
        raise Blocked('El MT5 de OLFX Connect no está disponible; revisa su instalación en la VPS')
    if not (CONNECT / 'private_key.pem').is_file():
        raise Blocked('Falta la clave local de OLFX Connect; no vuelvas a emparejar ni borres claves')
    return value


def decrypt_account(payload):
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    try:
        key = serialization.load_pem_private_key((CONNECT / 'private_key.pem').read_bytes(), password=None)
        aes = key.decrypt(base64.b64decode(payload['wrappedKey'], validate=True),
                          padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None))
        plain = AESGCM(aes).decrypt(base64.b64decode(payload['iv'], validate=True),
                                   base64.b64decode(payload['ciphertext'], validate=True), None)
        return json.loads(plain.decode('utf-8'))
    except Exception as exc:
        raise Blocked('No se pudo abrir el acceso cifrado de una cuenta; comprueba la vinculación original') from exc


def prepare_terminal(identifier, template):
    identifier = account_id(identifier)
    root = DATA / 'terminals'
    target = root / identifier
    executable = target / 'terminal64.exe'
    marker = target / 'olfx-managed.json'
    if executable.is_file():
        if not marker.is_file() or json.loads(marker.read_text()) != {'account_id': identifier}:
            raise Blocked('El terminal existente no pertenece a esta cuenta administrada')
        return executable
    source = Path(template)
    if not source.is_file() or source.name.lower() != 'terminal64.exe':
        raise Blocked('MT5 no está instalado en la VPS')
    if root.resolve() in source.resolve().parents or source.parent.resolve() in root.resolve().parents:
        raise Blocked('La plantilla no puede ser un terminal del copiador')
    root.mkdir(parents=True, exist_ok=True)
    temporary = root / (identifier + '.preparing')
    # One deterministic directory and lock per account. Preserve prior terminals/state.
    with exclusive(root / (identifier + '.prepare.lock')):
        if executable.is_file() and marker.is_file():
            return executable
        if temporary.exists():
            shutil.rmtree(temporary)
        excluded = {'mql5', 'logs', 'bases', 'history', 'tester', 'profiles', 'screenshots',
                    'accounts.dat', 'accounts.ini', 'terminal.ini', 'community.ini', 'origin.txt'}
        def ignored(folder, names):
            return [n for n in names if n.lower() in excluded or n.lower().endswith(('.log', '.tmp')) or (Path(folder)/n).is_symlink() or (hasattr(Path(folder)/n,'is_junction') and (Path(folder)/n).is_junction())]
        shutil.copytree(source.parent, temporary, ignore=ignored)
        atomic_json(temporary / 'olfx-managed.json', {'account_id': identifier})
        if target.exists():
            raise Blocked('Hay una preparación incompleta; revisa el diagnóstico de la VPS')
        temporary.replace(target)
    return executable


class Blob(ctypes.Structure):
    _fields_ = [('size', ctypes.c_ulong), ('data', ctypes.POINTER(ctypes.c_ubyte))]


def protect_secret(raw, decrypt=False):
    """DPAPI CurrentUser: an authorization file cannot be used by another user."""
    if sys.platform != 'win32':
        raise Blocked('La autorización demo requiere Windows')
    buffer = ctypes.create_string_buffer(raw)
    source = Blob(len(raw), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_ubyte)))
    output = Blob()
    function = ctypes.windll.crypt32.CryptUnprotectData if decrypt else ctypes.windll.crypt32.CryptProtectData
    if not function(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(output)):
        raise Blocked('Windows no pudo proteger o abrir la autorización demo')
    try:
        return ctypes.string_at(output.data, output.size)
    finally:
        ctypes.windll.kernel32.LocalFree(output.data)
        ctypes.memset(buffer, 0, len(raw))


def execution_secret(identifier, login, server):
    path = DATA / 'demo_authorizations' / (account_id(identifier) + '.bin')
    if not path.is_file():
        raise DemoAuthorizationRequired('Autoriza la ejecución de esta cuenta demo en la VPS')
    try:
        value = json.loads(protect_secret(path.read_bytes(), decrypt=True))
        if value['login'] != login or value['server'].casefold() != server.casefold() or not value['password']:
            raise ValueError('identity')
        return value['password']
    except Exception as exc:
        raise DemoAuthorizationRequired('La autorización demo no corresponde a esta cuenta o usuario Windows') from exc


def resolve_group(group, rows, local, *, need_execution=True):
    if group.get('settings', {}).get('version') != 2 or group.get('mode') not in ('paper', 'demo'):
        raise Blocked('Configuración administrada no válida')
    cfg = copy.deepcopy(group['settings'])
    cfg['version'] = 1
    cfg['managed'] = True
    by_id = {account_id(row['id']): row for row in rows}
    seen = set()
    for index, item in enumerate([cfg['master'], *cfg['followers']]):
        identifier = account_id(item.get('account_id'))
        if identifier in seen:
            raise Blocked('La maestra y las receptoras necesitan cuentas distintas')
        seen.add(identifier)
        row = by_id.get(identifier)
        if not row or row.get('platform') != 'mt5' or row.get('student_id') != group.get('owner_id') or row.get('agent_id') != group.get('agent_id') or row.get('status') == 'revoked' or row.get('admin_deleted_at'):
            raise Blocked('Cuenta desconectada o no asignada al grupo')
        info = decrypt_account(row['encrypted_payload'])
        login = int(info['login'])
        server = str(info['brokerServer']).strip()
        if login <= 0 or server.casefold() != row['broker_server'].strip().casefold() or not str(row['login_masked']).endswith(str(login)[-4:]):
            raise Blocked('La identidad cifrada no coincide con la cuenta conectada')
        password = str(info.get('investorPassword', ''))
        if not password:
            raise Blocked('La cuenta no tiene acceso de lectura')
        if need_execution and index and group['mode'] == 'demo' and item['enabled']:
            password = execution_secret(identifier, login, server)
        item.update(login=login, server=server, terminal_path=str(prepare_terminal(identifier, local['mt5_path'])),
                    _login_password=password, _portable=True,
                    _terminal_lock=str(DATA/'terminal-locks'/(identifier+'.lock')))
    validate_config(cfg)
    return {**group, 'settings': cfg}


def authorize_demo():
    from copy_vps import request
    import MetaTrader5 as api
    local = local_config()
    groups = request(local['agent_token'], {'action': 'agent-roster'})['groups']
    choices = {}
    for group in groups:
        result = request(local['agent_token'], {'action': 'agent-group', 'group_id': group['id']})
        connected = {row['id']: row for row in result['accounts']}
        for f in result['group']['settings']['followers']:
            choices[f['account_id']] = (result, connected[f['account_id']])
    if not choices:
        raise Blocked('Primero selecciona y guarda una receptora en el portal, en simulación')
    items = list(choices.items())
    for number, (_, (_, row)) in enumerate(items, 1):
        print(f"{number}. {row['login_masked']} - {row['broker_server']}")
    selected = int(input('Número de la cuenta demo que quieres autorizar: ')) - 1
    if selected < 0 or selected >= len(items):
        raise Blocked('Selección inválida')
    identifier, (result, row) = items[selected]
    if not result['group']['paused']:
        raise Blocked('Pausa primero el grupo desde el portal')
    resolved = resolve_group(result['group'], result['accounts'], local, need_execution=False)
    target = next(f for f in resolved['settings']['followers'] if f['account_id'] == identifier)
    target['_login_password'] = getpass.getpass('Contraseña principal de esta cuenta DEMO (no se muestra): ')
    # Demo/hedging/algorithmic authorization is verified before anything is stored.
    with MT5(api, resolved['settings'], target, demo=True):
        pass
    secret = {'login': target['login'], 'server': target['server'], 'password': target['_login_password']}
    encrypted = protect_secret(json.dumps(secret).encode())
    destination = DATA/'demo_authorizations'/(identifier+'.bin')
    destination.parent.mkdir(parents=True, exist_ok=True)
    temp = destination.with_suffix('.tmp');temp.write_bytes(encrypted);temp.replace(destination)
    print('Autorización demo guardada con protección de Windows. No se inició ninguna operación.')


if __name__ == '__main__':
    try:
        if len(sys.argv) == 2 and sys.argv[1] == 'authorize-demo':
            authorize_demo()
        else:
            local_config()
            print('Vinculación local y MT5 disponibles. No se muestran claves ni tokens.')
    except Exception as exc:
        print(str(exc) if isinstance(exc, Blocked) else 'No se pudo completar el diagnóstico local.')
        sys.exit(1)
