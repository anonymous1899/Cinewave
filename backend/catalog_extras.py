"""Provider-independent public portraits, artwork and Archive support."""
import json
import time
from threading import RLock
from urllib.parse import quote, urlparse
import requests
from fastapi import APIRouter, Query

router = APIRouter()
_cache = {}
_lock = RLock()
def cached(path, params):
    key = json.dumps([path, params], sort_keys=True)
    with _lock:
        hit = _cache.get(key)
        return hit[1] if hit and hit[0] > time.time() else None
def save(path, params, data, ttl=3600):
    key = json.dumps([path, params], sort_keys=True)
    with _lock:
        if len(_cache) >= 256:
            _cache.pop(next(iter(_cache)))
        _cache[key] = (time.time() + ttl, data)

@router.get('/portrait')
def portrait(name: str = Query(..., min_length=2, max_length=100)):
    key = 'portrait/' + name.strip().casefold()
    hit = cached(key, {})
    if hit is not None:
        return {'code': 0, 'data': hit}
    result = {'avatar': '', 'source': ''}
    try:
        response = requests.get('https://en.wikipedia.org/api/rest_v1/page/summary/' + quote(name.strip().replace(' ', '_'), safe=''), headers={'User-Agent': 'Cinewave/1.0 (movie cast portraits)'}, timeout=10)
        data = response.json() if response.ok else {}
        title = data.get('title', '').split(' (')[0].casefold()
        description = data.get('description', '').lower()
        image = (data.get('thumbnail') or {}).get('source', '')
        if data.get('type') == 'standard' and title == name.strip().casefold() and any(word in description for word in ('actor', 'actress', 'performer', 'comedian')) and urlparse(image).hostname in ('upload.wikimedia.org', 'thumb.wikimedia.org'):
            result = {'avatar': image, 'source': 'https://en.wikipedia.org/wiki/' + quote(data['title'].replace(' ', '_'), safe='')}
    except (requests.RequestException, ValueError):
        pass
    save(key, {}, result, 604800 if result['avatar'] else 3600)
    return {'code': 0, 'data': result}

