"""Local Watchmode adapter. Credentials never leave this server except in Watchmode headers."""
from __future__ import annotations
import hashlib
import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse, quote

import requests
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / '.env')
KEY = os.getenv('WATCHMODE_API_KEY', '')
CACHE_DIR = Path(os.getenv('WATCHMODE_CACHE_DIR') or ROOT / '.cache')
CACHE_DIR.mkdir(exist_ok=True)
DB = CACHE_DIR / 'watchmode.sqlite3'
LOCK = threading.RLock()
@contextmanager
def database():
    connection = sqlite3.connect(DB)
    try:
        with connection:
            yield connection
    finally:
        connection.close()

with database() as db:
    db.execute('CREATE TABLE IF NOT EXISTS responses (key TEXT PRIMARY KEY, expires REAL, payload TEXT)')

app = FastAPI(title='Cinewave Watchmode backend')
app.add_middleware(CORSMiddleware, allow_origins=['http://localhost:8081', 'http://127.0.0.1:8081'], allow_credentials=True, allow_methods=['GET', 'POST'], allow_headers=['*'])

def cache_key(path, params):
    return hashlib.sha256(json.dumps([path, params], sort_keys=True).encode()).hexdigest()

def cached(path, params):
    with database() as db:
        row = db.execute('SELECT expires,payload FROM responses WHERE key=?', (cache_key(path, params),)).fetchone()
    return json.loads(row[1]) if row and row[0] > time.time() else None

def save(path, params, data, ttl=86400):
    with database() as db:
        db.execute('INSERT OR REPLACE INTO responses VALUES(?,?,?)', (cache_key(path, params), time.time()+ttl, json.dumps(data)))

def upstream(path, params=None, ttl=86400):
    params = params or {}
    hit = cached(path, params)
    if hit is not None:
        return hit
    if not KEY:
        raise HTTPException(503, 'Watchmode API key is not configured on the server.')
    # Lock and recheck prevents duplicate calls from simultaneous phone/browser requests.
    with LOCK:
        hit = cached(path, params)
        if hit is not None:
            return hit
        try:
            response = requests.get('https://api.watchmode.com/v1/'+path.strip('/')+'/', params=params, headers={'X-API-Key': KEY}, timeout=25)
            data = response.json()
        except (requests.RequestException, ValueError):
            raise HTTPException(502, 'Watchmode is temporarily unreachable. Try again shortly.') from None
        if not response.ok:
            message = str(data.get('errorMessage') or data.get('message') or 'Watchmode rejected the request.') if isinstance(data, dict) else 'Watchmode rejected the request.'
            raise HTTPException(429 if response.status_code == 429 else 502, message.replace(KEY, '[redacted]'))
        save(path, params, data, ttl)
        return data

# Reuse the authenticated verification responses instead of spending more credits.
initial = CACHE_DIR / 'initial-list.json'
if initial.exists() and time.time()-initial.stat().st_mtime < 86400 and cached('list-titles', {'types':'movie,tv_series','sort_by':'popularity_desc','limit':12}) is None:
    save('list-titles', {'types':'movie,tv_series','sort_by':'popularity_desc','limit':12}, json.loads(initial.read_text()))
initial_detail = CACHE_DIR / 'initial-detail.json'
if initial_detail.exists() and time.time()-initial_detail.stat().st_mtime < 86400:
    seed = json.loads(initial_detail.read_text())
    if cached(f"title/{seed['id']}/details", {}) is None:
        save(f"title/{seed['id']}/details", {}, seed)

def map_title(raw):
    return {
        'id': str(raw['id']), 'subjectId': str(raw['id']), 'title': raw.get('title') or 'Untitled',
        'poster': raw.get('posterLarge') or raw.get('poster') or raw.get('posterMedium') or '',
        'backdrop': raw.get('backdrop') or '', 'score': str(raw.get('user_rating') or ''),
        'releaseTime': str(raw.get('year') or ''), 'description': raw.get('plot_overview') or '',
        'subjectType': 2 if raw.get('type') in ('tv_series','tv_miniseries') else 1,
        'runtime': f"{raw['runtime_minutes']} min" if raw.get('runtime_minutes') else '',
        'provider': 'watchmode', 'cast': [], 'tmdbId': raw.get('tmdb_id'), 'tmdbType': raw.get('tmdb_type'),
    }

def title_detail(title_id):
    return upstream(f'title/{title_id}/details')

def enrich(titles):
    def one(title):
        try:
            return map_title(title_detail(title['id']))
        except HTTPException:
            return map_title(title)
    with ThreadPoolExecutor(max_workers=3) as pool:
        return list(pool.map(one, titles))

def catalogue(category):
    raw = upstream('list-titles', {'types':'movie,tv_series','sort_by':'popularity_desc','limit':12})
    titles = enrich(raw.get('titles') or [])
    movies = [t for t in titles if t['subjectType'] == 1]
    series = [t for t in titles if t['subjectType'] == 2]
    if category == 'movies':
        sections = [{'title':'Movies in the spotlight','items':movies}]
    elif category == 'western':
        sections = [{'title':'Series in the spotlight','items':series}]
    elif category == 'rankings':
        sections = [{'title':'Highly rated discoveries','items':sorted(titles,key=lambda t:float(t['score'] or 0),reverse=True)}]
    elif category == 'anime':
        genres = upstream('genres', ttl=604800)
        animation_id = next((x['id'] for x in genres if x.get('name','').lower() == 'animation'), None)
        animated = upstream('list-titles', {'genres':str(animation_id),'sort_by':'popularity_desc','limit':8}) if animation_id else {}
        sections = [{'title':'Animated worlds','items':enrich(animated.get('titles') or [])}]
    else:
        sections = [{'title':'In the spotlight','items':titles}, {'title':'A night at the movies','items':movies}, {'title':'One more episode','items':series}]
    return {'code':0, 'provider':'watchmode', 'data':{'list':[x for x in sections if x['items']]}}

@app.get('/health')
def health():
    return {'status':'ok', 'provider':'watchmode', 'configured':bool(KEY)}

@app.get('/user-info')
def user_info():
    return {'logged_in':False, 'provider':'watchmode', 'mode':'Watchmode discovery'}

@app.post('/logout')
def logout():
    return {'status':'success'}

@app.get('/home')
def home():
    return catalogue('home')

@app.get('/movies')
def movies():
    return catalogue('movies')

@app.get('/western')
def series():
    return catalogue('western')

@app.get('/rankings')
def rankings():
    return catalogue('rankings')

@app.get('/anime')
def anime():
    return catalogue('anime')

@app.get('/search')
def search(q: str = Query('', max_length=120)):
    if len(q.strip()) < 2:
        return {'code':0,'data':{'items':[]}}
    raw = upstream('search', {'search_field':'name', 'search_value':q.strip(), 'types':'movie,tv'})
    return {'code':0,'data':{'items':enrich((raw.get('title_results') or [])[:8])}}

@app.get('/detail/{title_id}')
def detail(title_id: int):
    return {'code':0,'data':map_title(title_detail(title_id))}

@app.get('/credits/{title_id}')
def credits(title_id: int):
    raw = upstream(f'title/{title_id}/cast-crew', ttl=604800)
    people = raw if isinstance(raw, list) else []
    cast = sorted([c for c in people if c.get('type') == 'Cast'], key=lambda c: c.get('order') if isinstance(c.get('order'), int) else 999)
    return {'code': 0, 'data': {'cast': [{'name': c.get('full_name', ''), 'role': c.get('role', ''), 'avatar': ''} for c in cast[:18] if c.get('full_name')]}}

@app.get('/episodes/{title_id}')
def episodes(title_id: int):
    raw = upstream(f'title/{title_id}/episodes', {'include_sources':'false'}, ttl=21600)
    grouped = {}
    for entry in raw if isinstance(raw, list) else []:
        season, episode = entry.get('season_number'), entry.get('episode_number')
        if not isinstance(season, int) or not isinstance(episode, int) or season < 1 or episode < 1:
            continue
        grouped.setdefault(season, {})[episode] = {'id':str(entry.get('id') or f'{season}-{episode}'), 'episodeNumber':str(episode), 'title':entry.get('name') or f'Episode {episode}'}
    return {'code':0,'data':{'seasons':[{'seasonNumber':number,'episodes':[entries[n] for n in sorted(entries)]} for number,entries in sorted(grouped.items())]},'provider':'watchmode'}

@app.get('/sources/{title_id}')
def sources(title_id: int):
    raw = upstream(f'title/{title_id}/sources', ttl=21600)
    options=[]
    for source in raw if isinstance(raw,list) else []:
        link=source.get('web_url') or ''
        parsed=urlparse(link)
        if parsed.scheme not in ('https','http') or not parsed.hostname:
            continue
        options.append({'id':str(source.get('source_id') or ''), 'name':source.get('name') or 'Streaming service',
            'type':source.get('type') or '', 'region':source.get('region') or '', 'url':link,
            'price':source.get('price'), 'format':source.get('format') or '',
            'seasons':source.get('seasons'), 'episodes':source.get('episodes')})
    return {'code':0,'provider':'watchmode','data':options}

@app.get('/stream/{title_id}')
def stream(title_id: int):
    raise HTTPException(409, 'Watchmode provides provider links, not video streams. Choose a service under Where to watch.')


from backend.archive_source import create_router
app.include_router(create_router(cached, save))

from backend.discovery import create_router as create_discovery_router
app.include_router(create_discovery_router(upstream, enrich, title_detail))


@app.get('/portrait')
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

from backend.artwork import router as artwork_router
app.include_router(artwork_router)
