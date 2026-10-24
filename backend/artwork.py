"""Bounded public-image fallback. Never accepts arbitrary hosts or video URLs."""
from collections import OrderedDict
from threading import Lock
from urllib.parse import urlparse
import time
import requests
from fastapi import APIRouter, HTTPException, Query, Response

router = APIRouter()
HOSTS = {'image.tmdb.org', 'upload.wikimedia.org', 'thumb.wikimedia.org', 'pbcdn.aoneroom.com'}
LIMIT = 4 * 1024 * 1024
cache = OrderedDict()
lock = Lock()

def allowed(url):
    try:
        p = urlparse(url)
        return p.scheme == 'https' and p.hostname in HOSTS and p.port in (None, 443) and not p.username and not p.password and not p.fragment
    except ValueError:
        return False

@router.get('/artwork')
def artwork(url: str = Query(..., max_length=2000)):
    if not allowed(url):
        raise HTTPException(400, 'Unsupported artwork host.')
    with lock:
        hit = cache.get(url)
        if hit and hit[0] > time.time():
            return Response(hit[1], media_type=hit[2], headers={'Cache-Control': 'public, max-age=3600'})
    try:
        with requests.get(url, timeout=(5, 12), stream=True, allow_redirects=False, headers={'User-Agent': 'Cinewave/1.0 (public catalogue artwork)'}) as response:
            mime = response.headers.get('Content-Type', '').split(';')[0]
            if response.status_code != 200 or mime not in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'):
                raise HTTPException(502, 'Artwork is unavailable.')
            data = bytearray()
            for chunk in response.iter_content(65536):
                data.extend(chunk)
                if len(data) > LIMIT:
                    raise HTTPException(413, 'Artwork is too large.')
    except requests.RequestException:
        raise HTTPException(502, 'Artwork host is temporarily unreachable.') from None
    payload = bytes(data)
    with lock:
        cache[url] = (time.time() + 3600, payload, mime)
        while len(cache) > 16:
            cache.popitem(last=False)
    return Response(payload, media_type=mime, headers={'Cache-Control': 'public, max-age=3600'})
