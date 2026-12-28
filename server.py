"""ORIS : serveur de jeu (Python seul, aucune dépendance).

Sert les fichiers du jeu et les parties multijoueurs sur le même port.
    python server.py [port] [--open]
"""
import asyncio
import base64
import ctypes
import gzip
import hashlib
import json
import mimetypes
import os
import re
import socket
import sys
import unicodedata
import zlib
import urllib.parse
import urllib.request
import webbrowser

import admin
import party
from game import MAPS, MAP_TAG, MAX_PLAYERS, MODES, OPEN, PUBLIC, ROOT, TICK, WEAPONS, Player, Room, Socket, clean, now, num
from royale import Royale

# ==========================================================================
#  Serveur
# ==========================================================================
ROOMS = {}
LOBBY = set()


def bring(r, p):
    """Les amis du chef restés au menu le suivent dans sa partie, dans son équipe."""
    for m in party.followers(p):
        if sum(1 for q in r.players.values() if q.sock) >= getattr(r, "cap", MAX_PLAYERS):
            m.send({"t": "err", "s": f"La partie de {p.name} est complète."})
            continue
        LOBBY.discard(m)
        r.add(m, p.team if r.mode in ("tdm", "dom") else None)
    party.update(p)


def rooms_msg():
    return {"t": "rooms", "rooms": [r.info() for r in ROOMS.values()]}


def lan_ips():
    ips = set()
    try:
        ips.update(i[4][0] for i in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET))
    except OSError:
        pass
    try:                                    # aucune donnée envoyée : choisit seulement l'interface
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 9))
        main = s.getsockname()[0]
        s.close()
        ips.discard(main)
        return [main] + sorted(i for i in ips if not i.startswith("127."))
    except OSError:
        return sorted(i for i in ips if not i.startswith("127."))


# Musiques déposées dans public/mus : une par danse (sans fichier, le jeu garde sa propre musique) et celle du menu.
SONGS = {"menu": "menu", "floss": "floss", "fresh": "fresh", "billy": "billy", "billybounce": "billy", "justice": "justice", "orangejustice": "justice", "hips": "hips", "dehanche": "hips", "rage": "rage"}


def songs():
    out, d = {}, os.path.join(PUBLIC, "mus")
    for f in sorted(os.listdir(d)) if os.path.isdir(d) else ():
        a, ext = os.path.splitext(f)
        k = SONGS.get(re.sub("[^a-z]", "", unicodedata.normalize("NFD", a.lower())))
        if k and ext.lower() in (".mp3", ".m4a", ".ogg", ".wav") and os.path.getsize(os.path.join(d, f)) < (25e6 if k == "menu" else 12e6):
            out.setdefault(k, f)
    return out


def posters():
    """Images de l'écran de chargement : tout ce qui est déposé dans public/charge."""
    d = os.path.join(PUBLIC, "charge")
    return [f for f in (sorted(os.listdir(d)) if os.path.isdir(d) else ()) if f.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".avif")) and os.path.getsize(os.path.join(d, f)) < 6e6]


async def play(sock, port):
    p = Player("Recrue", sock)
    sock.send({"t": "hello", "id": p.id, "weapons": WEAPONS, "modes": {k: v[0] for k, v in MODES.items()},
               "maps": [{"id": m["id"], "name": m["name"], "desc": m["desc"], "br": m.get("br", 0)} for m in MAPS.values()],
               "songs": songs(), "urls": [f"http://{i}:{port}" for i in lan_ips()]})
    sock.send(rooms_msg())
    LOBBY.add(p)
    party.online(p)
    budget, at = 240.0, now()
    try:
        while (raw := await sock.recv()) is not None:
            budget = min(240, budget + (now() - at) * 160)
            at = now()
            budget -= 1
            if budget < 0:
                continue
            try:
                m = json.loads(raw)
            except ValueError:
                continue
            if not isinstance(m, dict):
                continue
            k = m.get("t")
            if k == "ping":
                sock.send({"t": "pong", "c": m.get("c"), "n": round(now(), 3)})
            elif k == "me":
                p.name = clean(m.get("name", ""), 16) or "Recrue"
                if p.adm and not admin.owner(p):                    # autre pseudo : le panneau secret se referme
                    p.adm, p.ch = False, set()
                    sock.send({"t": "adm", "off": 1})
                p.set_look(m.get("look"))
                p.set_loadout(m.get("lo"))
                p.set_card(m.get("sk"), m.get("cd"))
                if p.room:
                    p.room.cast({"t": "pi", "p": p.info()})
                party.update(p)
            elif k == "inv":
                sock.send({"t": "ann", "s": party.invite(p, clean(m.get("n", ""), 16))})
            elif k == "acc":
                e = party.accept(p, m.get("id"))
                if e:
                    sock.send({"t": "err", "s": e})
            elif k == "pleave":
                party.leave(p)
            elif k == "pkick":
                party.kick(p, m.get("id"))
            elif k == "pjoin" and not p.room and p.party and p.party.lead.room:      # rejoindre le chef déjà en partie
                q = p.party.lead
                r = q.room
                if r.id in ROOMS and sum(1 for x in r.players.values() if x.sock) < getattr(r, "cap", MAX_PLAYERS):
                    LOBBY.discard(p)
                    r.add(p, q.team if r.mode in ("tdm", "dom") else None)
                    party.update(p)
                else:
                    sock.send({"t": "err", "s": "La partie de ton ami est complète."})
            elif k == "create" and not p.room and len(ROOMS) < 12:
                mode = m.get("mode") if m.get("mode") in MODES else "tdm"
                name, diff = clean(m.get("name", ""), 28) or f"Partie de {p.name}", int(num(m.get("diff"), 0, 2))
                if mode == "br":
                    # Battle Royale : 60 bots de niveau régulier, sauf pour le panneau admin.
                    bots, diff = (int(num(m.get("bots"), 0, 60)), diff) if p.adm else (60, 1)
                    r = Royale(name, "ile", mode, bots, diff, 0, {2: 2, 4: 4}.get(m.get("squad"), 1))
                else:
                    r = Room(name, m.get("map") if m.get("map") in OPEN else "qasr", mode, int(num(m.get("bots"), 0, 15)), diff, num(m.get("minutes"), 3, 30, 10), size=int(num(m.get("size"), 0, 3)))
                ROOMS[r.id] = r
                LOBBY.discard(p)
                r.add(p)
                bring(r, p)
            elif k == "join" and not p.room:
                r = ROOMS.get(m.get("id"))
                if not r or sum(1 for q in r.players.values() if q.sock) >= getattr(r, "cap", MAX_PLAYERS):
                    sock.send({"t": "err", "s": "Cette partie est complète." if r else "Cette partie n'est plus disponible."})
                    continue
                if len(r.players) >= getattr(r, "cap", MAX_PLAYERS) and r.mode != "br" and not getattr(r, "size", 0):
                    r.remove(next(q for q in r.players.values() if q.brain))
                LOBBY.discard(p)
                r.add(p)
                bring(r, p)
            elif k == "leave" and p.room:
                p.room.remove(p)
                LOBBY.add(p)
                sock.send(rooms_msg())
                party.update(p)
            elif p.room:
                try:
                    if k == "adm":
                        if p.adm:
                            admin.command(p.room, p, m)
                    elif k != "say" or not admin.asks(p, m.get("s")):
                        p.room.message(p, m)
                except (TypeError, ValueError, KeyError, IndexError, AttributeError):
                    pass            # message mal formé : ignoré
    except (asyncio.IncompleteReadError, ConnectionError, OSError):
        pass
    finally:
        LOBBY.discard(p)
        if p.room:
            p.room.remove(p)
        party.offline(p)
        sock.close()


KINDS = {".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json", ".webp": "image/webp", ".bin": "application/octet-stream"}
ZIP = {}                                     # chemin -> (version, contenu compressé), calculé une seule fois


async def static(path, hd):
    """Réponse complète pour un fichier : version (ETag), cache du navigateur et compression."""
    m, packed = re.fullmatch(r"/maps/(\w+)\.json", path), False
    f = os.path.normpath(os.path.join(PUBLIC, "index.html" if path == "/" else path.lstrip("/")))
    if f.endswith(".bin") and not os.path.isfile(f):
        f, packed = f + ".gz", True          # déjà compressé sur le disque : aucun calcul pour le serveur
    if m and m[1] in MAPS:
        ext, tag, read = ".json", f"m{MAP_TAG}", lambda: json.dumps(MAPS[m[1]], separators=(",", ":")).encode()
    elif path == "/charge/":
        s = json.dumps(posters()).encode()
        ext, tag, read = ".json", f"c{zlib.crc32(s):x}", lambda: s
    elif f.startswith(PUBLIC + os.sep) and os.path.isfile(f):
        st = os.stat(f)
        ext, tag = os.path.splitext(f)[1], f"{st.st_mtime_ns:x}-{st.st_size:x}"

        def read():
            with open(f, "rb") as fh:
                return fh.read()
    else:
        return b"HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: 11\r\nConnection: close\r\n\r\nIntrouvable"
    # matières, ciels et sons changent rarement : gardés une journée. Le reste est revérifié à chaque visite.
    keep = "public, max-age=86400" if re.match(r"/(tex|sky|snd|img)/", path) else "no-cache"
    top = f"ETag: \"{tag}\"\r\nCache-Control: {keep}\r\nVary: Accept-Encoding\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n"
    if tag in hd.get("if-none-match", ""):
        return f"HTTP/1.1 304 Not Modified\r\n{top}\r\n".encode()
    kind = "application/octet-stream" if packed else KINDS.get(ext) or mimetypes.guess_type(f)[0] or "application/octet-stream"
    if packed:
        body = read()
        if "gzip" in hd.get("accept-encoding", ""):
            top += "Content-Encoding: gzip\r\n"
        else:
            body = gzip.decompress(body)
    elif ext in (".js", ".css", ".html", ".json", ".bin") and "gzip" in hd.get("accept-encoding", ""):
        if ZIP.get(path, ("",))[0] != tag:   # hors de la boucle de jeu : la partie en cours ne saccade pas
            ZIP[path] = (tag, await asyncio.to_thread(lambda: gzip.compress(read(), 6)))
        body, top = ZIP[path][1], top + "Content-Encoding: gzip\r\n"
    else:
        body = read()
    return f"HTTP/1.1 200 OK\r\nContent-Type: {kind}\r\nContent-Length: {len(body)}\r\n{top}\r\n".encode() + body


async def client(reader, writer):
    port = writer.get_extra_info("sockname")[1]
    try:
        head = (await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)).decode("latin1").split("\r\n")
        method, path = head[0].split(" ")[:2]
        hd = {a.lower(): b.strip() for a, _, b in (line.partition(":") for line in head[1:] if line)}
        if hd.get("upgrade", "").lower() == "websocket" and "sec-websocket-key" in hd:
            key = base64.b64encode(hashlib.sha1((hd["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
            writer.write(f"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {key}\r\n\r\n".encode())
            s = writer.get_extra_info("socket")
            if s:
                s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            return await play(Socket(reader, writer), port)
        path = urllib.parse.unquote(path.split("?")[0])
        if method != "GET":
            out = b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        else:
            out = await static(path, hd)
        writer.write(out)
        await writer.drain()
    except (asyncio.IncompleteReadError, asyncio.TimeoutError, asyncio.LimitOverrunError, ConnectionError, ValueError, OSError):
        pass
    finally:
        try:
            writer.close()
        except OSError:
            pass


async def loop():
    last = nxt = now()
    lobby_at = 0
    while True:
        nxt += TICK
        await asyncio.sleep(max(0, nxt - now()))
        t = now()
        if t - nxt > .5:
            nxt = t
        dt, last = min(.1, t - last), t
        for r in list(ROOMS.values()):
            try:
                r.tick(dt)
            except Exception:                # une partie en erreur ne doit pas arrêter le serveur
                import traceback
                traceback.print_exc()
            if t - r.empty_since > 12:
                del ROOMS[r.id]
        if t > lobby_at:
            lobby_at = t + 1.5
            for p in list(LOBBY):
                p.send(rooms_msg())


def already_running(port):
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=1) as r:
            return b"<title>ORIS</title>" in r.read(1500)
    except Exception:
        return False


async def main():
    args = [a for a in sys.argv[1:] if a != "--open"]
    show = "--open" in sys.argv
    first = int(args[0]) if args else int(os.environ.get("PORT", 8080))
    if sys.platform == "win32":
        ctypes.windll.winmm.timeBeginPeriod(1)       # minuterie précise pour les 30 mises à jour/s
    srv = None
    for port in range(first, first + 10):
        try:
            srv = await asyncio.start_server(client, "0.0.0.0", port, limit=65536)
            break
        except OSError:
            if already_running(port):
                print(f"Le jeu tourne déjà sur http://localhost:{port}")
                if show:
                    webbrowser.open(f"http://localhost:{port}")
                return
    if srv is None:
        print(f"Aucun port libre entre {first} et {first + 9}.")
        return
    if show:
        webbrowser.open(f"http://localhost:{port}")
    print("\n  ORIS : serveur prêt\n")
    print(f"  Sur ce PC          http://localhost:{port}")
    for i in lan_ips():
        print(f"  Pour tes amis      http://{i}:{port}")
    print("\n  Garde cette fenêtre ouverte pendant la partie.\n", flush=True)
    async with srv:
        await loop()


if __name__ == "__main__":
    if sys.stdout and hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
