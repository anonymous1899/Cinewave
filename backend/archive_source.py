"""Public Internet Archive catalogue and MP4 playback; no credentials required."""
import html
import re
from urllib.parse import quote

import requests
from fastapi import APIRouter, HTTPException, Query


def text(value):
    if isinstance(value, list):
        value = ', '.join(str(x) for x in value)
    return html.unescape(re.sub(r'<[^>]*>', ' ', str(value or ''))).strip()


def identifier(value):
    if not re.fullmatch(r'[A-Za-z0-9_.-]{1,200}', value) or value in ('.', '..'):
        raise HTTPException(400, 'Invalid Internet Archive identifier.')
    return value


def map_item(raw):
    ident = identifier(raw['identifier'])
    return {'id': 'ia:' + ident, 'title': text(raw.get('title')) or ident,
            'poster': 'https://archive.org/services/img/' + quote(ident),
            'releaseDate': text(raw.get('year') or raw.get('date'))[:4],
            'description': text(raw.get('description')), 'provider': 'archive',
            'runtime': text(raw.get('runtime')), 'subjectType': 1,
            'rights': text(raw.get('rights') or raw.get('licenseurl')),
            'itemUrl': 'https://archive.org/details/' + quote(ident)}


def playable_files(data):
    meta = data.get('metadata', {})
    if any(str(data.get(k, '')).lower() in ('true', '1') or str(meta.get(k, '')).lower() in ('true', '1') for k in ('is_dark', 'is_restricted', 'access-restricted-item')):
        raise HTTPException(403, 'This Archive item is restricted. Open its original page for access information.')
    files = []
    for f in data.get('files', []):
        name = f.get('name', '')
        if (not name.lower().endswith('.mp4') or str(f.get('private', '')).lower() in ('true', '1')
                or name.startswith('/') or '\\' in name or '..' in name.split('/')):
            continue
        files.append(f)
    # H.264 derivatives are usually the most compatible and economical mobile option.
    return sorted(files, key=lambda f: (0 if 'h.264' in f.get('format', '').lower() else 1, int(f.get('size') or 0)))


def create_router(cached, save):
    router = APIRouter(prefix='/archive')

    def get(path, params=None):
        params = params or {}
        key = 'archive:' + path
        hit = cached(key, params)
        if hit is not None:
            return hit
        try:
            response = requests.get('https://archive.org/' + path, params=params, timeout=30,
                                    headers={'User-Agent': 'Cinewave/1.0 (public video discovery)'})
            response.raise_for_status()
            data = response.json()
        except (requests.RequestException, ValueError):
            raise HTTPException(502, 'Internet Archive is temporarily unreachable. Please try again.') from None
        if not isinstance(data, dict) or data.get('error'):
            raise HTTPException(404, 'This Internet Archive item is unavailable.')
        save(key, params, data, 3600)
        return data

    def find(q=''):
        # Treat user input as plain words, never as a user-controlled Solr expression.
        words = re.findall(r'\w+', q, re.UNICODE)[:12]
        query = 'mediatype:movies AND collection:feature_films AND (format:"MPEG4" OR format:"h.264" OR format:"512Kb MPEG4")'
        if words:
            query += ' AND title:(' + ' AND '.join('"' + w + '"' for w in words) + ')'
        data = get('advancedsearch.php', {'q': query, 'fl[]': ['identifier', 'title', 'year', 'description'],
                                         'rows': 24, 'sort[]': 'downloads desc', 'output': 'json'})
        return [map_item(x) for x in data.get('response', {}).get('docs', [])]

    def metadata(ident):
        data = get('metadata/' + quote(identifier(ident)))
        if not data.get('metadata') or data['metadata'].get('mediatype') != 'movies':
            raise HTTPException(404, 'This video is unavailable on Internet Archive.')
        return data

    @router.get('')
    def home():
        return {'code': 0, 'data': [{'title': 'The Archive · classic cinema', 'items': find()}]}

    @router.get('/search')
    def search(q: str = Query('', max_length=120)):
        return {'code': 0, 'data': {'items': find(q) if len(q.strip()) >= 2 else []}}

    @router.get('/detail/{ident}')
    def detail(ident: str):
        data = metadata(ident)
        return {'code': 0, 'data': map_item({**data['metadata'], 'identifier': ident})}

    @router.get('/stream/{ident}')
    def stream(ident: str, quality: str = Query('', max_length=1000)):
        files = playable_files(metadata(ident))
        if not files:
            raise HTTPException(404, 'This item has no public MP4 file compatible with the mobile player.')
        selected = next((f for f in files if f['name'] == quality), files[0])
        return {'url': 'https://archive.org/download/' + quote(ident, safe='') + '/' + quote(selected['name'], safe='/'),
                'variants': [{'id': f['name'], 'label': f"MP4 · {round(int(f.get('size') or 0)/1048576)} MB"} for f in files],
                'selectedVariant': selected['name']}

    return router
