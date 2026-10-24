"""Cinewave MovieBox adapter. Only ordinary provider playback responses are used."""
import base64
import importlib
import json
import logging
import os
from pathlib import Path
import sys
import time
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import Cookie, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / 'backend/.env')
sys.path.insert(0, str(ROOT / '.backend'))
legacy = importlib.import_module('moviebox_api_server')
logging.getLogger('moviebox_api_server').setLevel(logging.WARNING)
logging.getLogger('moviebox_api.client').setLevel(logging.WARNING)
TOKEN = os.getenv('MOVIEBOX_TOKEN', '').strip()
USER_ID = os.getenv('MOVIEBOX_USER_ID', '').strip()

def configuration_error():
    if not TOKEN:
        return ''  # The existing adapter obtains a fresh guest session normally.
    # This checks expiry only; the provider remains responsible for authenticating it.
    try:
        part = TOKEN.split('.')[1]
        claims = json.loads(base64.urlsafe_b64decode(part + '=' * (-len(part) % 4)))
        if float(claims.get('exp', 0)) <= time.time():
            return 'MovieBox session has expired. Update MOVIEBOX_TOKEN in backend/.env.'
    except (ValueError, IndexError, TypeError):
        return 'MovieBox session token is invalid. Update MOVIEBOX_TOKEN in backend/.env.'
    return ''

original_session = legacy.get_session
def get_session(session_id=None):
    session = original_session(session_id)
    if TOKEN and session['auth'].is_guest_mode:
        session['auth'].update_session(TOKEN, USER_ID or None)
    return session
legacy.get_session = get_session

app = FastAPI(title='Cinewave MovieBox backend')

@app.middleware('http')
async def require_configuration(request, call_next):
    error = configuration_error()
    if error and request.method != 'OPTIONS' and request.url.path not in ('/', '/health', '/docs', '/openapi.json'):
        return JSONResponse(status_code=503, content={'detail': error})
    return await call_next(request)

origins = os.getenv('CORS_ORIGINS', '').split(',')
origins += [f'http://{host}:{port}' for host in ('localhost', '127.0.0.1') for port in (8081, 8082, 8083)]
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in origins if x.strip()], allow_credentials=True, allow_methods=['GET', 'POST'], allow_headers=['*'])

@app.get('/health')
@app.get('/')
def health():
    error = configuration_error()
    return {'status': 'ok', 'provider': 'moviebox', 'configured': not bool(error), 'mode': 'account' if TOKEN else 'guest', 'message': error}

# Preserve the existing session/authentication and catalogue handlers. Do not
# expose the legacy stream recovery, download, proxy or local-process launch routes.
ALLOWED = {'/user-info', '/request-otp', '/login', '/register', '/logout', '/home', '/movies', '/western', '/anime', '/rankings', '/trending', '/discovery', '/search', '/episodes/{series_id}'}
app.router.routes.extend(route for route in legacy.app.routes if getattr(route, 'path', '') in ALLOWED)

def checked(response):
    if response.get('code') not in (None, 0, '0'):
        raise HTTPException(502, 'MovieBox rejected the request. Check that its session is current and has access to this title.')
    return response.get('data') or {}

def playable_response(response, quality=''):
    data = checked(response)
    streams = data.get('streamList') or data.get('streams') or []
    streams = [x for x in streams if isinstance(x, dict) and urlparse(x.get('url') or '').scheme in ('https', 'http')]
    # Never decode signing metadata, reconstruct protected URLs or retry using
    # impersonated devices. Keep the confirmed upgrade notice out of playback.
    streams = [x for x in streams if urlparse(x['url']).path.rsplit('/', 1)[-1] != '80da52722ee7de7a4303290af6783424.mp4']
    if not streams:
        raise HTTPException(502, 'MovieBox returned no playable video, or returned its discontinued-version notice. No stream recovery was attempted.')
    selected = next((x for x in streams if str(x.get('quality') or x.get('resolution') or '').rstrip('p') == quality.rstrip('p')), streams[0])
    return {'url': selected['url'], 'cookie': selected.get('signCookie') or data.get('signCookie') or '', 'isHls': '.m3u8' in urlparse(selected['url']).path, 'qualityList': list(dict.fromkeys(str(x.get('quality') or x.get('resolution')) for x in streams if x.get('quality') or x.get('resolution')))}

@app.get('/detail/{subject_id}')
def detail(subject_id: str, session_id: str | None = Cookie(None)):
    data = checked(get_session(session_id)['content'].get_movie_detail(subject_id))
    if not data.get('title') and not data.get('name'):
        raise HTTPException(404, 'This title is unavailable.')
    mapped = legacy.map_item(data)
    mapped['provider'] = 'moviebox'
    mapped['cast'] = [legacy.map_actor(x) for x in data.get('staffList') or data.get('actorList') or []]
    mapped['languages'] = [{'id': None, 'subjectId': x['subjectId'], 'name': x['lanName'], 'type': 'dub'} for x in data.get('dubs') or [] if x.get('subjectId') and x.get('lanName')]
    mapped['languages'] += [{'id': x['resourceId'], 'subjectId': subject_id, 'name': x['name'], 'type': 'resource'} for x in data.get('resourceDetectors') or [] if x.get('resourceId') and x.get('name')]
    return {'code': 0, 'data': mapped}

@app.get('/stream/{subject_id}')
def stream(subject_id: str, season: int = 1, episode: int = 1, quality: str = '', resource_id: str | None = None, session_id: str | None = Cookie(None)):
    s = get_session(session_id)
    details = checked(s['content'].get_movie_detail(subject_id))
    is_movie = str(details.get('subjectType') or details.get('type')) == '1'
    response = s['stream'].get_play_info(subject_id, season=None if is_movie else season, episode=None if is_movie else episode, resource_id=resource_id)
    return playable_response(response, quality)

@app.get('/credits/{subject_id}')
def credits(subject_id: str, session_id: str | None = Cookie(None)):
    data = checked(get_session(session_id)['content'].get_movie_detail(subject_id))
    return {'code': 0, 'data': {'cast': [legacy.map_actor(x) for x in data.get('staffList') or data.get('actorList') or []]}}

@app.get('/recommendations/{subject_id}')
def recommendations(subject_id: str, session_id: str | None = Cookie(None)):
    response = get_session(session_id)['content'].get_recommendations(subject_id)
    checked(response)
    return {'code': 0, 'data': {'items': [legacy.map_item(x) for x in legacy._extract_items(response) if isinstance(x, dict)]}}

from backend.catalog_extras import router, cached, save
from backend.artwork import router as artwork_router
from backend.archive_source import create_router
app.include_router(router)
app.include_router(artwork_router)
app.include_router(create_router(cached, save))
