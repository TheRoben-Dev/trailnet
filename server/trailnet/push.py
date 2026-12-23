"""Web Push without a third-party client: encrypts a message (RFC 8291) and identifies this server (RFC 8292).

The push services of browser vendors carry the messages, so they see which device gets one, when, and how large it
is. The text is encrypted for the device, and only the device has the key.
"""

from __future__ import annotations

import base64
import json
import os
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import httpx
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

# Chrome, Edge and other Chromium browsers, Firefox, Safari and iOS, and older Edge. The server never posts anywhere else.
SERVICES = ("fcm.googleapis.com", ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com")
CONTACT = "https://github.com/TheRoben-Dev/trailnet"  # Apple refuses messages that name no contact.
RECORD = 4096
MAX_TEXT = 3000  # Every service takes 4 KB, including what the encryption adds.


class PushError(Exception):
    """The push service didn't take the message."""

    def __init__(self, status: int):
        super().__init__(f"the push service answered {status}" if status else "the push service can't be reached")
        self.status = status


class Gone(PushError):
    """The device no longer wants messages."""


@dataclass(frozen=True)
class Target:
    endpoint: str
    p256dh: str
    auth: str


def encode(value: bytes) -> str:
    return base64.urlsafe_b64encode(value).rstrip(b"=").decode()


def decode(value: str) -> bytes:
    return base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)


def new_key() -> str:
    return encode(ec.generate_private_key(ec.SECP256R1()).private_numbers().private_value.to_bytes(32, "big"))


def private(key: str) -> ec.EllipticCurvePrivateKey:
    return ec.derive_private_key(int.from_bytes(decode(key), "big"), ec.SECP256R1())


def point(key: ec.EllipticCurvePrivateKey) -> bytes:
    return key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)


def public_key(key: str) -> str:
    return encode(point(private(key)))


def valid_target(target: Target) -> bool:
    try:
        url = urlsplit(target.endpoint)
        host = url.hostname or ""
        known = any(host.endswith(s) if s.startswith(".") else host == s for s in SERVICES)
        if len(target.endpoint) > 1000 or url.scheme != "https" or url.netloc != host or not known:
            return False
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), decode(target.p256dh))
        return len(decode(target.auth)) == 16
    except ValueError:
        return False


def derive(salt: bytes, secret: bytes, info: bytes, length: int) -> bytes:
    return HKDF(hashes.SHA256(), length, salt, info).derive(secret)


def encrypt(text: bytes, target: Target, salt: bytes | None = None, once: ec.EllipticCurvePrivateKey | None = None) -> bytes:
    """`salt` and `once` are new for every message. Only the test with the RFC's own example passes them."""
    salt, once = salt or os.urandom(16), once or ec.generate_private_key(ec.SECP256R1())
    theirs, ours = decode(target.p256dh), point(once)
    shared = once.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), theirs))
    secret = derive(decode(target.auth), shared, b"WebPush: info\0" + theirs + ours, 32)
    key = derive(salt, secret, b"Content-Encoding: aes128gcm\0", 16)
    nonce = derive(salt, secret, b"Content-Encoding: nonce\0", 12)
    header = salt + RECORD.to_bytes(4, "big") + bytes([len(ours)]) + ours
    return header + AESGCM(key).encrypt(nonce, text + b"\x02", None)


class Sender:
    def __init__(self, key: str, client: httpx.AsyncClient):
        self.key, self.client = private(key), client
        self.public = public_key(key)
        self.tokens: dict[str, tuple[float, str]] = {}

    def token(self, origin: str) -> str:
        """Proves that the message comes from the server the device signed up with. Apple wants these reused."""
        now = time.time()
        found = self.tokens.get(origin)
        if found and found[0] > now + 3600:
            return found[1]
        expires = now + 12 * 3600
        claims = {"aud": origin, "exp": int(expires), "sub": CONTACT}
        body = ".".join(encode(json.dumps(part, separators=(",", ":")).encode()) for part in ({"typ": "JWT", "alg": "ES256"}, claims))
        r, s = decode_dss_signature(self.key.sign(body.encode(), ec.ECDSA(hashes.SHA256())))
        token = f"{body}.{encode(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"
        self.tokens[origin] = (expires, token)
        return token

    async def send(self, target: Target, message: dict[str, Any], ttl: int) -> None:
        text = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode()
        if len(text) > MAX_TEXT:
            raise ValueError("the message is too long")
        url = urlsplit(target.endpoint)
        headers = {
            "Authorization": f"vapid t={self.token(f'https://{url.netloc}')}, k={self.public}", "TTL": str(max(60, ttl)),
            "Urgency": "normal", "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream",
        }
        try:
            response = await self.client.post(target.endpoint, content=encrypt(text, target), headers=headers)
        except httpx.HTTPError:
            raise PushError(0) from None
        if response.status_code in (404, 410):
            raise Gone(response.status_code)
        if not response.is_success:
            raise PushError(response.status_code)
